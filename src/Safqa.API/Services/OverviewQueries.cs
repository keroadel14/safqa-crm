using Microsoft.EntityFrameworkCore;
using Safqa.Application;
using Safqa.Domain;
using Safqa.Infrastructure;
namespace Safqa.API;

/// Dashboard numbers computed from real rows, scoped like every other query (tenant + rep ownership).
public static class OverviewQueries
{
    /// Period-over-period change in %, rounded to 1 decimal. Previous = 0 gives null ("nothing to compare") unless both are 0.
    public static decimal? Pct(decimal current, decimal previous) =>
        previous == 0 ? (current == 0 ? 0m : null) : Math.Round((current - previous) / previous * 100m, 1);

    static decimal Rate(int part, int whole) => whole == 0 ? 0m : Math.Round(part * 100m / whole, 1);

    public static async Task<OverviewDto> BuildAsync(SafqaDbContext db, ICurrentUser me, DateTime now, string currency, CancellationToken ct)
    {
        var d30 = now.AddDays(-30); var d60 = now.AddDays(-60);
        var firstMonth = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc).AddMonths(-5);
        var leads = db.Leads.ScopedTo(me); var deals = db.Deals.ScopedTo(me);

        // ---- leads
        var leadsTotal = await leads.CountAsync(ct);
        var leadsCur = await leads.CountAsync(l => l.CreatedAt >= d30, ct);
        var leadsPrev = await leads.CountAsync(l => l.CreatedAt >= d60 && l.CreatedAt < d30, ct);
        var leadRows = await leads.Where(l => l.CreatedAt >= firstMonth).Select(l => new { l.CreatedAt, Converted = l.ConvertedAt != null }).ToListAsync(ct);

        // ---- deals
        var dealsTotal = await deals.CountAsync(ct);
        var dealsCur = await deals.CountAsync(d => d.CreatedAt >= d30, ct);
        var dealsPrev = await deals.CountAsync(d => d.CreatedAt >= d60 && d.CreatedAt < d30, ct);
        var dealRows = await deals.Where(d => d.CreatedAt >= firstMonth).Select(d => d.CreatedAt).ToListAsync(ct);

        // ---- revenue = amount of WON deals, by the moment they were closed
        var won = deals.Where(d => d.Status == DealStatus.Won);
        var revTotal = await won.SumAsync(d => (decimal?)d.Amount, ct) ?? 0m;
        var revCur = await won.Where(d => d.ClosedAt >= d30).SumAsync(d => (decimal?)d.Amount, ct) ?? 0m;
        var revPrev = await won.Where(d => d.ClosedAt >= d60 && d.ClosedAt < d30).SumAsync(d => (decimal?)d.Amount, ct) ?? 0m;
        var wonRows = await won.Where(d => d.ClosedAt >= firstMonth).Select(d => new { d.ClosedAt, d.Amount }).ToListAsync(ct);

        // ---- conversion = share of leads of a cohort that were converted (cohort = leads created in the window)
        var convTotal = Rate(await leads.CountAsync(l => l.ConvertedAt != null, ct), leadsTotal);
        var convCurN = await leads.CountAsync(l => l.CreatedAt >= d30 && l.ConvertedAt != null, ct);
        var convPrevN = await leads.CountAsync(l => l.CreatedAt >= d60 && l.CreatedAt < d30 && l.ConvertedAt != null, ct);
        var convCur = Rate(convCurN, leadsCur); var convPrev = Rate(convPrevN, leadsPrev);

        var months = Enumerable.Range(0, 6).Select(i => firstMonth.AddMonths(i)).ToList();
        bool In(DateTime? t, DateTime m) => t is { } x && x.Year == m.Year && x.Month == m.Month;

        var leadTrend = months.Select(m => (decimal)leadRows.Count(r => In(r.CreatedAt, m))).ToList();
        var dealTrend = months.Select(m => (decimal)dealRows.Count(r => In(r, m))).ToList();
        var revTrend = months.Select(m => wonRows.Where(r => In(r.ClosedAt, m)).Sum(r => r.Amount)).ToList();
        var convTrend = months.Select(m => { var inMonth = leadRows.Where(r => In(r.CreatedAt, m)).ToList(); return Rate(inMonth.Count(r => r.Converted), inMonth.Count); }).ToList();

        var sources = (await leads.GroupBy(l => l.Source).Select(g => new { Source = g.Key, Count = g.Count() }).ToListAsync(ct))
            .OrderByDescending(s => s.Count).Select(s => new SourceSlice(s.Source, s.Count)).ToList();

        return new OverviewDto(
            new Metric(leadsTotal, leadsCur, leadsPrev, Pct(leadsCur, leadsPrev), leadTrend),
            new Metric(dealsTotal, dealsCur, dealsPrev, Pct(dealsCur, dealsPrev), dealTrend),
            new Metric(revTotal, revCur, revPrev, Pct(revCur, revPrev), revTrend),
            new Metric(convTotal, convCur, convPrev, leadsCur == 0 || leadsPrev == 0 ? null : Math.Round(convCur - convPrev, 1), convTrend),
            sources, currency);
    }
}
