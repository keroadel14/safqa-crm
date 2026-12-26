using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Safqa.Application;
using Safqa.Domain;
namespace Safqa.Infrastructure;

public class SafqaDbContext(DbContextOptions<SafqaDbContext> o, Microsoft.AspNetCore.Http.IHttpContextAccessor? http = null) : IdentityDbContext<IdentityUser<Guid>, IdentityRole<Guid>, Guid>(o), IAppDbContext
{
    public DbSet<Lead> Leads => Set<Lead>();
    public DbSet<Contact> Contacts => Set<Contact>();
    public DbSet<Company> Companies => Set<Company>();
    public DbSet<Deal> Deals => Set<Deal>();
    public DbSet<PipelineStage> Stages => Set<PipelineStage>();
    public DbSet<DealStageHistory> StageHistory => Set<DealStageHistory>();
    public DbSet<LeadRoutingRule> RoutingRules => Set<LeadRoutingRule>();
    public DbSet<UserProfile> Profiles => Set<UserProfile>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<Team> Teams => Set<Team>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<Quote> Quotes => Set<Quote>();
    public DbSet<QuoteLine> QuoteLines => Set<QuoteLine>();
    public DbSet<TaskItem> Tasks => Set<TaskItem>();
    public DbSet<Activity> Activities => Set<Activity>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<ActivityLog> ActivityLogs => Set<ActivityLog>();

    protected override void ConfigureConventions(ModelConfigurationBuilder c) => c.Properties<decimal>().HavePrecision(18, 2);

    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);
        // Global soft-delete filter for every BaseEntity
        foreach (var t in b.Model.GetEntityTypes().Where(t => typeof(BaseEntity).IsAssignableFrom(t.ClrType)))
            typeof(SafqaDbContext).GetMethod(nameof(Filter), System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!
                .MakeGenericMethod(t.ClrType).Invoke(null, [b]);

        b.Entity<Deal>(e =>
        {
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.Property(x => x.Version).IsConcurrencyToken();
            e.HasIndex(x => new { x.OrganizationId, x.Number }).IsUnique();
            e.HasIndex(x => new { x.OwnerId, x.Status, x.ExpectedCloseDate });
            e.HasIndex(x => x.StageId);
            e.ToTable(t => { t.HasCheckConstraint("ck_deal_amount", "\"Amount\" >= 0"); t.HasCheckConstraint("ck_deal_prob", "\"Probability\" BETWEEN 0 AND 100"); });
        });
        b.Entity<Lead>(e => { e.HasIndex(x => new { x.OwnerId, x.Status }); e.HasIndex(x => x.Email); e.HasIndex(x => x.Phone); });
        b.Entity<Contact>(e => e.HasIndex(x => new { x.OrganizationId, x.Email }).IsUnique().HasFilter("\"Email\" IS NOT NULL AND \"DeletedAt\" IS NULL"));
        b.Entity<Company>(e => e.HasIndex(x => new { x.OrganizationId, x.Domain }).IsUnique().HasFilter("\"Domain\" IS NOT NULL AND \"DeletedAt\" IS NULL"));
        b.Entity<PipelineStage>(e => e.HasIndex(x => new { x.OrganizationId, x.Position }).IsUnique());
        b.Entity<DealStageHistory>(e => { e.Property(x => x.AmountAtChange).HasPrecision(18, 2); e.HasIndex(x => x.DealId); e.HasIndex(x => new { x.ToStageId, x.ChangedAt }); });
        b.Entity<AuditLog>(e => { e.HasIndex(x => new { x.OrganizationId, x.At }); e.HasIndex(x => new { x.OrganizationId, x.EntityType, x.EntityId }); });
        // Round-robin cursor: PostgreSQL xmin as optimistic-concurrency token, so two requests cannot both advance from the same rule state.
        if (Database.IsNpgsql())
            b.Entity<LeadRoutingRule>().Property<uint>("xmin").HasColumnType("xid").ValueGeneratedOnAddOrUpdate().IsConcurrencyToken();
        b.HasSequence<long>("quote_seq").StartsAt(1);
        b.Entity<Quote>(e =>
        {
            e.HasMany(q => q.Lines).WithOne().HasForeignKey(l => l.QuoteId);
            e.HasIndex(x => new { x.OrganizationId, x.Number }).IsUnique(); e.HasIndex(x => x.DealId);
            e.ToTable(t => t.HasCheckConstraint("ck_quote_totals", "\"Subtotal\" >= 0 AND \"DiscountTotal\" >= 0 AND \"VatTotal\" >= 0 AND \"Total\" >= 0"));
        });
        b.Entity<QuoteLine>().ToTable(t => t.HasCheckConstraint("ck_quoteline_values", "\"Quantity\" > 0 AND \"UnitPrice\" >= 0 AND \"DiscountPct\" BETWEEN 0 AND 100 AND \"VatRate\" BETWEEN 0 AND 100"));
        b.Entity<Product>(e => { e.HasIndex(x => new { x.OrganizationId, x.Sku }).IsUnique(); e.ToTable(t => t.HasCheckConstraint("ck_product_price", "\"UnitPrice\" >= 0 AND \"VatRate\" BETWEEN 0 AND 100")); });
        b.Entity<Team>().HasIndex(x => new { x.OrganizationId, x.Name }).IsUnique();
        b.Entity<TaskItem>().HasIndex(x => new { x.OwnerId, x.State, x.DueAt });
        b.Entity<Activity>().HasIndex(x => new { x.OwnerId, x.OccurredAt });
        b.Entity<RefreshToken>().HasIndex(x => x.TokenHash).IsUnique();
        b.Entity<ActivityLog>().HasIndex(x => new { x.EntityType, x.EntityId });

        // ---- query-pattern indexes (dashboard, lists, exports) ----
        b.Entity<Lead>(e => { e.HasIndex(x => new { x.OrganizationId, x.Status, x.CreatedAt }); e.HasIndex(x => new { x.OrganizationId, x.Source }); });
        b.Entity<Deal>().HasIndex(x => new { x.OrganizationId, x.Status, x.ClosedAt });
        b.Entity<Quote>().HasIndex(x => new { x.OrganizationId, x.Status, x.CreatedAt });
        b.Entity<TaskItem>().HasIndex(x => new { x.OrganizationId, x.State, x.DueAt });
        b.Entity<Activity>().HasIndex(x => new { x.OrganizationId, x.OccurredAt });

        // ---- referential integrity (no cascading hard-deletes: the app soft-deletes; optional links are nulled) ----
        b.Entity<Deal>(e =>
        {
            e.HasOne<PipelineStage>().WithMany().HasForeignKey(x => x.StageId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne<Contact>().WithMany().HasForeignKey(x => x.PrimaryContactId).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<Contact>().HasOne<Company>().WithMany().HasForeignKey(x => x.CompanyId).OnDelete(DeleteBehavior.SetNull);
        b.Entity<Quote>().HasOne<Deal>().WithMany().HasForeignKey(x => x.DealId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<QuoteLine>().HasOne<Product>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.SetNull);
        b.Entity<TaskItem>(e =>
        {
            e.HasOne<Deal>().WithMany().HasForeignKey(x => x.DealId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne<Lead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<Activity>(e =>
        {
            e.HasOne<Deal>().WithMany().HasForeignKey(x => x.DealId).OnDelete(DeleteBehavior.SetNull);
            e.HasOne<Lead>().WithMany().HasForeignKey(x => x.LeadId).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<DealStageHistory>(e =>
        {
            e.HasOne<Deal>().WithMany().HasForeignKey(x => x.DealId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne<PipelineStage>().WithMany().HasForeignKey(x => x.ToStageId).OnDelete(DeleteBehavior.Restrict);
        });
    }
    public async Task<IRoutingScope> BeginRoutingScopeAsync(Guid orgId, CancellationToken ct = default)
    {
        if (!Database.IsNpgsql()) return new NoopRoutingScope();
        var tx = await Database.BeginTransactionAsync(ct);
        var key = "lead-routing:" + orgId;
        // transaction-scoped advisory lock: concurrent lead creations of the SAME organisation queue up here; other tenants are unaffected
        await Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))", ct);
        return new TxRoutingScope(tx);
    }

    sealed class NoopRoutingScope : IRoutingScope
    {
        public Task CommitAsync(CancellationToken ct = default) => Task.CompletedTask;
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }

    sealed class TxRoutingScope(Microsoft.EntityFrameworkCore.Storage.IDbContextTransaction tx) : IRoutingScope
    {
        public Task CommitAsync(CancellationToken ct = default) => tx.CommitAsync(ct);
        public ValueTask DisposeAsync() => tx.DisposeAsync();      // rolls back when not committed
    }

    /// Audit snapshots must never capture credentials or tokens.
    static bool IsSensitive(string name) => new[] { "password", "token", "secret", "hash", "stamp" }.Any(k => name.Contains(k, StringComparison.OrdinalIgnoreCase));

    static void Filter<T>(ModelBuilder b) where T : BaseEntity => b.Entity<T>().HasQueryFilter(x => x.DeletedAt == null);

    public override async Task<int> SaveChangesAsync(CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        foreach (var e in ChangeTracker.Entries<BaseEntity>().ToList())
        {
            if (e.State == EntityState.Deleted && e.Entity is not DealStageHistory) { e.State = EntityState.Modified; e.Entity.DeletedAt = now; }
            if (e.State is EntityState.Modified) e.Entity.UpdatedAt = now;
        }
        // Immutable audit trail for key entities
        Guid? actor = Guid.TryParse(http?.HttpContext?.User.FindFirst("sub")?.Value, out var actorId) ? actorId : null;
        var audits = ChangeTracker.Entries().Where(e => e.Entity is Deal or Lead or Contact or Company && e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .Select(e => new AuditLog
            {
                OrganizationId = ((OwnedEntity)e.Entity).OrganizationId, UserId = actor,
                EntityType = e.Entity.GetType().Name, EntityId = ((BaseEntity)e.Entity).Id, Action = e.State.ToString(), At = now,
                OldValues = e.State == EntityState.Added ? null : System.Text.Json.JsonSerializer.Serialize(e.Properties.Where(p => p.IsModified && !IsSensitive(p.Metadata.Name)).ToDictionary(p => p.Metadata.Name, p => p.OriginalValue)),
                NewValues = e.State == EntityState.Deleted ? null : System.Text.Json.JsonSerializer.Serialize(e.Properties.Where(p => (e.State == EntityState.Added || p.IsModified) && !IsSensitive(p.Metadata.Name)).ToDictionary(p => p.Metadata.Name, p => p.CurrentValue))
            }).ToList();
        AuditLogs.AddRange(audits);
        return await base.SaveChangesAsync(ct);
    }
}

public class AuditLog
{
    public long Id { get; set; }
    public Guid OrganizationId { get; set; }     // tenant owner of the audited record
    public Guid? UserId { get; set; }
    public string EntityType { get; set; } = "";
    public Guid EntityId { get; set; }
    public string Action { get; set; } = "";
    public string? OldValues { get; set; }
    public string? NewValues { get; set; }
    public DateTime At { get; set; }
}
