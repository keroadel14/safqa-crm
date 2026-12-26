using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Safqa.Application;
using Safqa.Domain;
using Safqa.Infrastructure;
namespace Safqa.API.Controllers;

[ApiController, Route("api/v1/tasks"), Authorize]
public class TasksController(SafqaDbContext db, ICurrentUser me) : ControllerBase
{
    static DateTime Utc(DateTime d) => d.Kind == DateTimeKind.Utc ? d : d.ToUniversalTime();

    IQueryable<TaskDto> Project(IQueryable<TaskItem> tasks, DateTime now)
    {
        var org = me.OrganizationId;
        return from t in tasks
               join d in db.Deals.Where(x => x.OrganizationId == org) on t.DealId equals (Guid?)d.Id into dj from d in dj.DefaultIfEmpty()
               join l in db.Leads.Where(x => x.OrganizationId == org) on t.LeadId equals (Guid?)l.Id into lj from l in lj.DefaultIfEmpty()
               select new TaskDto(t.Id, t.Title, t.DueAt, t.State, t.State == TaskState.Open && t.DueAt < now, t.DealId, d.Name, t.LeadId, l == null ? null : l.FirstName + " " + l.LastName);
    }

    [HttpGet]
    public async Task<PagedResult<TaskDto>> List([FromQuery] TaskQuery q, CancellationToken ct)
    {
        var page = Math.Max(1, q.Page); var size = Math.Clamp(q.PageSize, 1, 100); var now = DateTime.UtcNow;
        var tasks = db.Tasks.ScopedTo(me);
        if (q.State is { } s) tasks = tasks.Where(t => t.State == s);
        var total = await tasks.CountAsync(ct);
        var items = await Project(tasks.OrderBy(t => t.State).ThenBy(t => t.DueAt).Skip((page - 1) * size).Take(size), now).ToListAsync(ct);
        return new PagedResult<TaskDto>(items, total, page, size);
    }

    [HttpPost]
    public async Task<TaskDto> Create(CreateTaskRequest r, CancellationToken ct)
    {
        Deal? deal = null;
        if (r.DealId is { } did) deal = await db.Deals.ScopedTo(me).FirstOrDefaultAsync(x => x.Id == did, ct) ?? throw new NotFoundException("Deal not found");
        if (r.LeadId is { } lid && !await db.Leads.ScopedTo(me).AnyAsync(x => x.Id == lid, ct)) throw new NotFoundException("Lead not found");
        var t = new TaskItem { OrganizationId = me.OrganizationId, OwnerId = me.UserId, Title = r.Title.Trim(), DueAt = Utc(r.DueAt), DealId = r.DealId, LeadId = r.LeadId };
        db.Tasks.Add(t);
        await db.SaveChangesAsync(ct);
        if (deal is not null) await SyncNextTask(deal, ct);
        return await Load(t.Id, ct);
    }

    [HttpPut("{id:guid}/state")]
    public async Task<TaskDto> SetState(Guid id, SetTaskStateRequest r, CancellationToken ct)
    {
        var t = await db.Tasks.ScopedTo(me).FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException("Task not found");
        t.State = r.State;
        await db.SaveChangesAsync(ct);
        if (t.DealId is { } did && await db.Deals.ScopedTo(me).FirstOrDefaultAsync(x => x.Id == did, ct) is { } deal) await SyncNextTask(deal, ct);
        return await Load(t.Id, ct);
    }

    /// A deal's NextTaskAt (used by the "stalled deals" counter) is the earliest due date among its open tasks.
    async Task SyncNextTask(Deal deal, CancellationToken ct)
    {
        deal.NextTaskAt = await db.Tasks.Where(x => x.DealId == deal.Id && x.State == TaskState.Open).MinAsync(x => (DateTime?)x.DueAt, ct);
        await db.SaveChangesAsync(ct);
    }

    async Task<TaskDto> Load(Guid id, CancellationToken ct) => await Project(db.Tasks.ScopedTo(me).Where(x => x.Id == id), DateTime.UtcNow).FirstAsync(ct);
}
