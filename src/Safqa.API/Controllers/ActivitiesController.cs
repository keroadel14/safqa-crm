using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Safqa.Application;
using Safqa.Domain;
using Safqa.Infrastructure;
namespace Safqa.API.Controllers;

[ApiController, Route("api/v1/activities"), Authorize]
public class ActivitiesController(SafqaDbContext db, ICurrentUser me) : ControllerBase
{
    static DateTime Utc(DateTime d) => d.Kind == DateTimeKind.Utc ? d : d.ToUniversalTime();

    IQueryable<ActivityDto> Project(IQueryable<Activity> items)
    {
        var org = me.OrganizationId;
        return from a in items
               join d in db.Deals.Where(x => x.OrganizationId == org) on a.DealId equals (Guid?)d.Id into dj from d in dj.DefaultIfEmpty()
               join l in db.Leads.Where(x => x.OrganizationId == org) on a.LeadId equals (Guid?)l.Id into lj from l in lj.DefaultIfEmpty()
               select new ActivityDto(a.Id, a.Type, a.Subject, a.OccurredAt, a.DealId, d.Name, a.LeadId, l == null ? null : l.FirstName + " " + l.LastName);
    }

    [HttpGet]
    public async Task<PagedResult<ActivityDto>> List([FromQuery] ActivityQuery q, CancellationToken ct)
    {
        var page = Math.Max(1, q.Page); var size = Math.Clamp(q.PageSize, 1, 100);
        var items = db.Activities.ScopedTo(me);
        if (q.Type is { } t) items = items.Where(a => a.Type == t);
        var total = await items.CountAsync(ct);
        var rows = await Project(items.OrderByDescending(a => a.OccurredAt).Skip((page - 1) * size).Take(size)).ToListAsync(ct);
        return new PagedResult<ActivityDto>(rows, total, page, size);
    }

    [HttpPost]
    public async Task<ActivityDto> Create(CreateActivityRequest r, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        Deal? deal = null; Lead? lead = null;
        if (r.DealId is { } did) deal = await db.Deals.ScopedTo(me).FirstOrDefaultAsync(x => x.Id == did, ct) ?? throw new NotFoundException("Deal not found");
        if (r.LeadId is { } lid) lead = await db.Leads.ScopedTo(me).FirstOrDefaultAsync(x => x.Id == lid, ct) ?? throw new NotFoundException("Lead not found");

        var a = new Activity { OrganizationId = me.OrganizationId, OwnerId = me.UserId, Type = r.Type, Subject = r.Subject.Trim(), OccurredAt = r.OccurredAt is { } o ? Utc(o) : now, DealId = r.DealId, LeadId = r.LeadId };
        db.Activities.Add(a);
        // keep the fields the rest of the app already relies on: deal freshness and "first contact" of a lead (notes are not contact)
        if (deal is not null && a.OccurredAt <= now && (deal.LastActivityAt is null || deal.LastActivityAt < a.OccurredAt)) deal.LastActivityAt = a.OccurredAt;
        if (lead is not null && r.Type != ActivityType.Note && a.OccurredAt <= now && lead.FirstContactedAt is null) lead.FirstContactedAt = a.OccurredAt;
        await db.SaveChangesAsync(ct);
        return await Project(db.Activities.ScopedTo(me).Where(x => x.Id == a.Id)).FirstAsync(ct);
    }
}
