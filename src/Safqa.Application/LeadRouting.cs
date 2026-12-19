using Microsoft.EntityFrameworkCore;
using Safqa.Domain;
namespace Safqa.Application;

public class LeadRoutingService(IAppDbContext db)
{
    /// Round-robin over active reps (team-scoped when the rule has a team). Rule matching: exact source, then catch-all.
    public async Task<Guid?> PickOwnerAsync(Guid orgId, LeadSource source, CancellationToken ct)
    {
        var rule = await db.RoutingRules.Where(r => r.OrganizationId == orgId && r.Source == source).FirstOrDefaultAsync(ct)
                ?? await db.RoutingRules.Where(r => r.OrganizationId == orgId && r.Source == null).FirstOrDefaultAsync(ct);
        if (rule is null || rule.Strategy == RoutingStrategy.Manual) return null;

        var reps = await db.Profiles
            .Where(p => p.OrganizationId == orgId && p.IsActive && p.Role == UserRole.Rep
                        && (rule.TeamId == null || p.TeamId == rule.TeamId))
            .OrderBy(p => p.Id).Select(p => p.Id).ToListAsync(ct);
        if (reps.Count == 0) return null;

        var idx = rule.LastAssignedUserId is null ? -1 : reps.IndexOf(rule.LastAssignedUserId.Value);
        var next = reps[(idx + 1) % reps.Count];
        rule.LastAssignedUserId = next;   // persisted by caller's SaveChanges (same unit of work)
        return next;
    }

    /// Picks an owner, builds the lead and saves the lead plus the advanced round-robin cursor in ONE SaveChanges.
    /// Routing for one organisation is serialised by a transaction-scoped PostgreSQL advisory lock (see IAppDbContext.BeginRoutingScopeAsync),
    /// so concurrent requests take turns instead of racing; other organisations are never blocked. The cursor row also carries an
    /// optimistic-concurrency token (xmin) as a safety net for writers that bypass the lock (e.g. an admin editing the rule).
    public async Task<Lead> CreateRoutedLeadAsync(Guid orgId, LeadSource source, Guid? explicitOwner, Func<Guid?, Lead> build, CancellationToken ct)
    {
        if (explicitOwner is not null)            // no routing, no cursor: plain insert
        {
            var direct = build(explicitOwner);
            db.Leads.Add(direct);
            await db.SaveChangesAsync(ct);
            return direct;
        }

        await using var scope = await db.BeginRoutingScopeAsync(orgId, ct);
        for (var attempt = 1; ; attempt++)
        {
            var owner = await PickOwnerAsync(orgId, source, ct);
            var lead = build(owner);
            db.Leads.Add(lead);
            try { await db.SaveChangesAsync(ct); await scope.CommitAsync(ct); return lead; }
            catch (DbUpdateConcurrencyException) when (attempt < 5) { db.ChangeTracker.Clear(); }
            catch (DbUpdateConcurrencyException) { throw new ConflictException("ROUTING_CONFLICT", "Lead routing was modified concurrently; please retry."); }
        }
    }
}
