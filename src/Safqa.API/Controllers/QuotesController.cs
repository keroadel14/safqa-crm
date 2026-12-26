using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Safqa.Application;
using Safqa.Domain;
using Safqa.Infrastructure;
namespace Safqa.API.Controllers;

[ApiController, Route("api/v1/quotes"), Authorize]
public class QuotesController(SafqaDbContext db, ICurrentUser me, QuotePdfService pdf, IConfiguration cfg) : ControllerBase
{
    /// Paged, optionally filtered by status. Reps see only their own quotes (ScopedTo); managers/admins see the organisation.
    [HttpGet]
    public async Task<PagedResult<QuoteListDto>> List([FromQuery] QuoteQuery qy, CancellationToken ct)
    {
        var page = Math.Max(1, qy.Page); var size = Math.Clamp(qy.PageSize, 1, 100);
        var quotes = db.Quotes.ScopedTo(me);
        if (qy.Status is { } st) quotes = quotes.Where(x => x.Status == st);
        var total = await quotes.CountAsync(ct);
        var org = me.OrganizationId; var uid = me.UserId;
        var rows = await (from x in quotes.OrderByDescending(x => x.CreatedAt).Skip((page - 1) * size).Take(size)
                          join d in db.Deals.Where(d => d.OrganizationId == org) on x.DealId equals d.Id
                          join p in db.Profiles.Where(p => p.OrganizationId == org) on x.OwnerId equals (Guid?)p.Id into pj
                          from p in pj.DefaultIfEmpty()
                          select new { x.Id, x.Number, DealName = d.Name, x.Status, x.Total, x.Currency, x.CreatedAt, Max = x.Lines.Max(l => (decimal?)l.DiscountPct), Owner = p == null ? null : p.FullName, x.OwnerId, x.RejectionReason }).ToListAsync(ct);
        var items = rows.Select(r => new QuoteListDto(r.Id, r.Number, r.DealName, r.Status, r.Total, r.Currency, r.CreatedAt, r.Max ?? 0m, r.Owner, r.OwnerId == uid, r.RejectionReason)).ToList();
        return new PagedResult<QuoteListDto>(items, total, page, size);
    }

    [HttpPost]
    public async Task<ActionResult<QuoteResult>> Create(CreateQuoteRequest r, CancellationToken ct)
    {
        var deal = await db.Deals.ScopedTo(me).FirstOrDefaultAsync(d => d.Id == r.DealId, ct) ?? throw new NotFoundException("Deal not found");
        // Server is the source of truth for prices: product lines must reference an active product of THIS organisation
        // and take its price / VAT from the catalogue, never from the request.
        var productIds = r.Lines.Where(l => l.ProductId.HasValue).Select(l => l.ProductId!.Value).Distinct().ToList();
        var products = productIds.Count == 0 ? new Dictionary<Guid, Product>()
            : await db.Products.Where(p => productIds.Contains(p.Id) && p.OrganizationId == me.OrganizationId && p.IsActive).ToDictionaryAsync(p => p.Id, ct);
        if (products.Count != productIds.Count) throw new NotFoundException("Product not found");
        if (products.Values.Any(p => p.Currency != deal.Currency)) throw new DomainRuleException("CURRENCY_MISMATCH", "Product currency differs from the deal currency");
        var lines = r.Lines.Select(l => l.ProductId is { } pid ? l with { UnitPrice = products[pid].UnitPrice, VatRate = products[pid].VatRate } : l).ToList();
        var calc = QuoteCalculator.Calculate(lines.Select(l => new QuoteCalculator.Line(l.Quantity, l.UnitPrice, l.DiscountPct, l.VatRate)));

        // Discount approval workflow: any line above the user's limit puts the quote in PendingApproval.
        decimal limit = me.Role == UserRole.Admin ? 100 : (await db.Profiles.FirstAsync(p => p.Id == me.UserId, ct)).DiscountLimitPct;
        var needs = lines.Max(l => l.DiscountPct) > limit;

        var seq = await db.Database.SqlQuery<long>($"SELECT nextval('quote_seq') AS \"Value\"").SingleAsync(ct);
        var q = new Quote
        {
            OrganizationId = me.OrganizationId, OwnerId = me.UserId, Number = $"QT-{seq:0000}", DealId = deal.Id, Currency = deal.Currency,
            Status = needs ? QuoteStatus.PendingApproval : QuoteStatus.Draft, ValidUntil = r.ValidUntil, Terms = r.Terms,
            Subtotal = calc.Subtotal, DiscountTotal = calc.DiscountTotal, VatTotal = calc.VatTotal, Total = calc.Total,
            Lines = lines.Select((l, i) => new QuoteLine
            {
                ProductId = l.ProductId, Description = l.Description, Quantity = l.Quantity, UnitPrice = l.UnitPrice,
                DiscountPct = l.DiscountPct, VatRate = l.VatRate, LineTotal = calc.LineTotals[i], Position = i
            }).ToList()
        };
        db.Quotes.Add(q);
        await db.SaveChangesAsync(ct);
        return new QuoteResult(q.Id, q.Number, q.Status, q.Total, q.Currency, needs);
    }

    [HttpPost("{id:guid}/approve"), Authorize(Policy = Policies.ManagerOrAdmin)]
    public async Task<QuoteResult> Approve(Guid id, CancellationToken ct)
    {
        var q = await db.Quotes.Include(x => x.Lines).FirstOrDefaultAsync(x => x.Id == id && x.OrganizationId == me.OrganizationId, ct) ?? throw new NotFoundException("Quote not found");
        if (q.Status != QuoteStatus.PendingApproval) throw new ConflictException("INVALID_STATE", "Quote is not pending approval");
        if (q.OwnerId == me.UserId && me.Role != UserRole.Admin) throw new DomainRuleException("FORBIDDEN", "You cannot approve your own quote");
        // the approver must themselves be allowed to give this discount (admins: unlimited)
        if (me.Role != UserRole.Admin)
        {
            var approverLimit = (await db.Profiles.FirstAsync(p => p.Id == me.UserId, ct)).DiscountLimitPct;
            if (q.Lines.Count > 0 && q.Lines.Max(l => l.DiscountPct) > approverLimit)
                throw new DomainRuleException("FORBIDDEN", "Discount exceeds your approval limit; an administrator must approve it");
        }
        q.Status = QuoteStatus.Approved; q.ApprovedBy = me.UserId; q.ApprovedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        return new QuoteResult(q.Id, q.Number, q.Status, q.Total, q.Currency, false);
    }

    [HttpPost("{id:guid}/reject"), Authorize(Policy = Policies.ManagerOrAdmin)]
    public async Task<QuoteResult> Reject(Guid id, RejectQuoteRequest r, CancellationToken ct)
    {
        var q = await db.Quotes.FirstOrDefaultAsync(x => x.Id == id && x.OrganizationId == me.OrganizationId, ct) ?? throw new NotFoundException("Quote not found");
        if (q.Status != QuoteStatus.PendingApproval) throw new ConflictException("INVALID_STATE", "Quote is not pending approval");
        if (q.OwnerId == me.UserId && me.Role != UserRole.Admin) throw new DomainRuleException("FORBIDDEN", "You cannot decide on your own quote");
        q.Status = QuoteStatus.Rejected; q.RejectedBy = me.UserId; q.RejectedAt = DateTime.UtcNow; q.RejectionReason = r.Reason.Trim();
        await db.SaveChangesAsync(ct);
        return new QuoteResult(q.Id, q.Number, q.Status, q.Total, q.Currency, false);
    }

    [HttpGet("{id:guid}/pdf")]
    public async Task<IActionResult> Pdf(Guid id, [FromQuery] string lang = "en", CancellationToken ct = default)
    {
        var q = await db.Quotes.ScopedTo(me).Include(x => x.Lines).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Quote not found");
        var deal = await db.Deals.FirstAsync(d => d.Id == q.DealId, ct);
        var company = deal.CompanyId is { } cid ? await db.Companies.Where(c => c.Id == cid).Select(c => c.Name).FirstOrDefaultAsync(ct) : null;
        var bytes = pdf.Generate(q, deal.Name, company, cfg["Org:Name"] ?? "ORVEX CRM", lang);
        return File(bytes, "application/pdf", $"{q.Number}.pdf");
    }
}

[ApiController, Route("api/v1/products"), Authorize]
public class ProductsController(SafqaDbContext db, ICurrentUser me) : ControllerBase
{
    static ProductAdminDto ToAdmin(Product p) => new(p.Id, p.Name, p.Sku, p.UnitPrice, p.Currency, p.VatRate, p.IsActive);

    /// Active catalogue for the quote builder (small, not paged).
    [HttpGet]
    public async Task<List<ProductDto>> List(CancellationToken ct) =>
        await db.Products.Where(p => p.OrganizationId == me.OrganizationId && p.IsActive).OrderBy(p => p.Name)
            .Select(p => new ProductDto(p.Id, p.Name, p.Sku, p.UnitPrice, p.Currency, p.VatRate)).ToListAsync(ct);

    /// Management view: paged, searchable, optionally including deactivated products.
    [HttpGet("manage"), Authorize(Policy = Policies.ManagerOrAdmin)]
    public async Task<PagedResult<ProductAdminDto>> Manage([FromQuery] ProductQuery q, CancellationToken ct)
    {
        var page = Math.Max(1, q.Page); var size = Math.Clamp(q.PageSize, 1, 100);
        var products = db.Products.Where(p => p.OrganizationId == me.OrganizationId);
        if (!q.IncludeInactive) products = products.Where(p => p.IsActive);
        if (!string.IsNullOrWhiteSpace(q.Q)) { var like = $"%{q.Q.Trim()}%"; products = products.Where(p => EF.Functions.ILike(p.Name, like) || EF.Functions.ILike(p.Sku, like)); }
        var total = await products.CountAsync(ct);
        var items = await products.OrderBy(p => p.Name).Skip((page - 1) * size).Take(size).ToListAsync(ct);
        return new PagedResult<ProductAdminDto>(items.Select(ToAdmin).ToList(), total, page, size);
    }

    [HttpPost, Authorize(Policy = Policies.ManagerOrAdmin)]
    public async Task<ProductDto> Create(ProductRequest r, CancellationToken ct)
    {
        if (await db.Products.AnyAsync(p => p.OrganizationId == me.OrganizationId && p.Sku == r.Sku, ct)) throw new ConflictException("DUPLICATE_SKU", "SKU already exists");
        var p = new Product { OrganizationId = me.OrganizationId, Name = r.Name.Trim(), Sku = r.Sku.Trim(), UnitPrice = r.UnitPrice, Currency = r.Currency.ToUpperInvariant(), VatRate = r.VatRate };
        db.Products.Add(p); await db.SaveChangesAsync(ct);
        return new ProductDto(p.Id, p.Name, p.Sku, p.UnitPrice, p.Currency, p.VatRate);
    }

    /// Existing quote lines keep their own price snapshot, so editing or deactivating a product never changes issued quotes.
    [HttpPut("{id:guid}"), Authorize(Policy = Policies.ManagerOrAdmin)]
    public async Task<ProductAdminDto> Update(Guid id, UpdateProductRequest r, CancellationToken ct)
    {
        var p = await db.Products.FirstOrDefaultAsync(x => x.Id == id && x.OrganizationId == me.OrganizationId, ct) ?? throw new NotFoundException("Product not found");
        var sku = r.Sku.Trim();
        if (await db.Products.AnyAsync(x => x.OrganizationId == me.OrganizationId && x.Sku == sku && x.Id != id, ct)) throw new ConflictException("DUPLICATE_SKU", "SKU already exists");
        p.Name = r.Name.Trim(); p.Sku = sku; p.UnitPrice = r.UnitPrice; p.Currency = r.Currency.ToUpperInvariant(); p.VatRate = r.VatRate; p.IsActive = r.IsActive;
        await db.SaveChangesAsync(ct);
        return ToAdmin(p);
    }
}
