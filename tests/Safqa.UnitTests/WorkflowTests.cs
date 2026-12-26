using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Safqa.API;
using Safqa.API.Controllers;
using Safqa.Application;
using Safqa.Domain;
using Safqa.Infrastructure;
using static Safqa.UnitTests.TestHelpers;
namespace Safqa.UnitTests;

public class OverviewTests
{
    static readonly DateTime Now = new(2027, 1, 20, 12, 0, 0, DateTimeKind.Utc);
    static readonly Guid Other = Guid.Parse("00000000-0000-0000-0000-0000000000b2");
    static Lead L(Guid org, Guid owner, int daysAgo, LeadSource src, bool converted = false) => new()
    { OrganizationId = org, OwnerId = owner, FirstName = "a", LastName = "b", Source = src, CreatedAt = Now.AddDays(-daysAgo), ConvertedAt = converted ? Now.AddDays(-daysAgo) : null };
    static Deal D(Guid org, int n, DealStatus st, decimal amount, int createdDaysAgo, int? closedDaysAgo = null, Guid? owner = null) => new()
    { OrganizationId = org, OwnerId = owner ?? Id(1), Number = $"DL-{n}", Name = $"d{n}", StageId = Guid.NewGuid(), Status = st, Amount = amount, CreatedAt = Now.AddDays(-createdDaysAgo), ClosedAt = closedDaysAgo is { } c ? Now.AddDays(-c) : null };

    [Theory]
    [InlineData(110, 100, 10.0)]
    [InlineData(50, 100, -50.0)]
    [InlineData(0, 0, 0.0)]
    public void Pct_is_the_rounded_period_over_period_change(double cur, double prev, double expected) =>
        OverviewQueries.Pct((decimal)cur, (decimal)prev).Should().Be((decimal)expected);

    [Fact]
    public void Pct_has_no_value_when_there_is_nothing_to_compare_against() => OverviewQueries.Pct(5, 0).Should().BeNull();

    [Fact]
    public async Task Counts_the_two_30_day_windows_groups_sources_and_never_includes_another_organisation()
    {
        var db = NewDb();
        db.Leads.AddRange(
            L(Org, Id(1), 5, LeadSource.Website), L(Org, Id(1), 10, LeadSource.Website), L(Org, Id(1), 20, LeadSource.Referral),   // current window: 3
            L(Org, Id(1), 35, LeadSource.Social), L(Org, Id(1), 50, LeadSource.Website),                                        // previous window: 2
            L(Org, Id(1), 100, LeadSource.Other),                                                                               // older
            L(Other, Id(1), 3, LeadSource.Website), L(Other, Id(1), 4, LeadSource.Website));                                    // foreign tenant
        await db.SaveChangesAsync();
        var o = await OverviewQueries.BuildAsync(db, User(Id(9), UserRole.Manager), Now, "SAR", default);
        o.Leads.Total.Should().Be(6); o.Leads.Current.Should().Be(3); o.Leads.Previous.Should().Be(2); o.Leads.ChangePct.Should().Be(50.0m);
        o.LeadSources.Select(s => (s.Source, s.Count)).Should().Equal((LeadSource.Website, 3), (LeadSource.Referral, 1), (LeadSource.Social, 1), (LeadSource.Other, 1));
        o.Leads.Trend.Should().HaveCount(6);
    }

    [Fact]
    public async Task A_rep_only_sees_their_own_numbers()
    {
        var db = NewDb();
        db.Leads.AddRange(L(Org, Id(1), 2, LeadSource.Website), L(Org, Id(1), 3, LeadSource.Website), L(Org, Id(2), 4, LeadSource.Referral));
        db.Deals.AddRange(D(Org, 1, DealStatus.Open, 100, 2, owner: Id(1)), D(Org, 2, DealStatus.Open, 100, 2, owner: Id(2)));
        await db.SaveChangesAsync();
        var o = await OverviewQueries.BuildAsync(db, User(Id(1), UserRole.Rep), Now, "SAR", default);
        o.Leads.Total.Should().Be(2); o.Deals.Total.Should().Be(1); o.LeadSources.Should().ContainSingle(s => s.Source == LeadSource.Website);
    }

    [Fact]
    public async Task Revenue_is_the_amount_of_won_deals_by_closing_date_and_ignores_open_and_lost_deals()
    {
        var db = NewDb();
        db.Deals.AddRange(
            D(Org, 1, DealStatus.Won, 1000, 40, closedDaysAgo: 5), D(Org, 2, DealStatus.Won, 400, 80, closedDaysAgo: 40),
            D(Org, 3, DealStatus.Open, 9999, 10), D(Org, 4, DealStatus.Lost, 7777, 10, closedDaysAgo: 3), D(Other, 5, DealStatus.Won, 5555, 10, closedDaysAgo: 2));
        await db.SaveChangesAsync();
        var o = await OverviewQueries.BuildAsync(db, User(Id(9), UserRole.Admin), Now, "SAR", default);
        o.Revenue.Total.Should().Be(1400); o.Revenue.Current.Should().Be(1000); o.Revenue.Previous.Should().Be(400); o.Revenue.ChangePct.Should().Be(150.0m);
        o.Deals.Total.Should().Be(4);
    }

    [Fact]
    public async Task Conversion_rate_is_the_share_of_each_cohort_that_converted_and_changes_in_percentage_points()
    {
        var db = NewDb();
        db.Leads.AddRange(L(Org, Id(1), 1, LeadSource.Website, converted: true), L(Org, Id(1), 2, LeadSource.Website), L(Org, Id(1), 3, LeadSource.Website), L(Org, Id(1), 4, LeadSource.Website),   // 1/4 = 25%
                          L(Org, Id(1), 35, LeadSource.Website, converted: true), L(Org, Id(1), 36, LeadSource.Website));                                                                         // 1/2 = 50%
        await db.SaveChangesAsync();
        var o = await OverviewQueries.BuildAsync(db, User(Id(9), UserRole.Admin), Now, "SAR", default);
        o.Conversion.Current.Should().Be(25.0m); o.Conversion.Previous.Should().Be(50.0m); o.Conversion.ChangePct.Should().Be(-25.0m);
        o.Conversion.Total.Should().Be(33.3m);       // 2 of 6 leads, all time
    }

    [Fact]
    public async Task Rates_have_no_change_figure_when_a_window_has_no_leads()
    {
        var db = NewDb(); db.Leads.Add(L(Org, Id(1), 2, LeadSource.Website)); await db.SaveChangesAsync();
        (await OverviewQueries.BuildAsync(db, User(Id(9), UserRole.Admin), Now, "SAR", default)).Conversion.ChangePct.Should().BeNull();
    }
}

public class TaskAndActivityTests
{
    static readonly Guid Other = Guid.Parse("00000000-0000-0000-0000-0000000000b2");

    [Fact]
    public async Task Creating_and_finishing_tasks_keeps_the_deals_next_task_date_in_sync()
    {
        var db = NewDb(); var stages = SeedStages(db);
        var deal = new Deal { OrganizationId = Org, OwnerId = Id(1), Number = "DL-1", Name = "Acme", StageId = stages[0].Id }; db.Deals.Add(deal); await db.SaveChangesAsync();
        var c = new TasksController(db, User(Id(1), UserRole.Rep));
        var soon = DateTime.UtcNow.AddDays(1); var later = DateTime.UtcNow.AddDays(5);
        var t1 = await c.Create(new CreateTaskRequest("Call", soon, deal.Id, null), default);
        await c.Create(new CreateTaskRequest("Send quote", later, deal.Id, null), default);
        db.Deals.Single().NextTaskAt.Should().BeCloseTo(soon, TimeSpan.FromSeconds(1));
        (await c.SetState(t1.Id, new SetTaskStateRequest(TaskState.Done), default)).State.Should().Be(TaskState.Done);
        db.Deals.Single().NextTaskAt.Should().BeCloseTo(later, TimeSpan.FromSeconds(1));
    }

    [Fact]
    public async Task Overdue_is_only_true_for_open_tasks_in_the_past_and_open_tasks_list_first()
    {
        var db = NewDb();
        db.Tasks.AddRange(new TaskItem { OrganizationId = Org, OwnerId = Id(1), Title = "done", DueAt = DateTime.UtcNow.AddDays(-3), State = TaskState.Done },
                          new TaskItem { OrganizationId = Org, OwnerId = Id(1), Title = "late", DueAt = DateTime.UtcNow.AddDays(-1) },
                          new TaskItem { OrganizationId = Org, OwnerId = Id(1), Title = "later", DueAt = DateTime.UtcNow.AddDays(2) });
        await db.SaveChangesAsync();
        var page = await new TasksController(db, User(Id(1), UserRole.Rep)).List(new TaskQuery(), default);
        page.Items.Select(t => (t.Title, t.Overdue)).Should().Equal(("late", true), ("later", false), ("done", false));
    }

    [Fact]
    public async Task A_rep_cannot_see_or_change_a_colleagues_task_and_other_organisations_are_invisible()
    {
        var db = NewDb();
        var mine = new TaskItem { OrganizationId = Org, OwnerId = Id(1), Title = "mine", DueAt = DateTime.UtcNow };
        var theirs = new TaskItem { OrganizationId = Org, OwnerId = Id(2), Title = "theirs", DueAt = DateTime.UtcNow };
        var foreign = new TaskItem { OrganizationId = Other, OwnerId = Id(1), Title = "foreign", DueAt = DateTime.UtcNow };
        db.Tasks.AddRange(mine, theirs, foreign); await db.SaveChangesAsync();
        var c = new TasksController(db, User(Id(1), UserRole.Rep));
        (await c.List(new TaskQuery(), default)).Items.Select(t => t.Title).Should().Equal("mine");
        await FluentActions.Awaiting(() => c.SetState(theirs.Id, new SetTaskStateRequest(TaskState.Done), default)).Should().ThrowAsync<NotFoundException>();
        await FluentActions.Awaiting(() => c.SetState(foreign.Id, new SetTaskStateRequest(TaskState.Done), default)).Should().ThrowAsync<NotFoundException>();
    }

    [Fact]
    public async Task A_task_cannot_be_linked_to_another_organisations_deal_or_lead()
    {
        var db = NewDb();
        var deal = new Deal { OrganizationId = Other, OwnerId = Id(1), Number = "DL-9", Name = "x", StageId = Guid.NewGuid() };
        var lead = new Lead { OrganizationId = Other, OwnerId = Id(1), FirstName = "a", LastName = "b" };
        db.AddRange(deal, lead); await db.SaveChangesAsync();
        var c = new TasksController(db, User(Id(1), UserRole.Admin));
        await FluentActions.Awaiting(() => c.Create(new CreateTaskRequest("x", DateTime.UtcNow, deal.Id, null), default)).Should().ThrowAsync<NotFoundException>();
        await FluentActions.Awaiting(() => c.Create(new CreateTaskRequest("x", DateTime.UtcNow, null, lead.Id), default)).Should().ThrowAsync<NotFoundException>();
        db.Tasks.Should().BeEmpty();
    }

    [Fact]
    public async Task Logging_a_call_marks_the_first_contact_but_a_note_does_not()
    {
        var db = NewDb();
        var a = new Lead { OrganizationId = Org, OwnerId = Id(1), FirstName = "a", LastName = "b" }; var b = new Lead { OrganizationId = Org, OwnerId = Id(1), FirstName = "c", LastName = "d" };
        db.Leads.AddRange(a, b); await db.SaveChangesAsync();
        var c = new ActivitiesController(db, User(Id(1), UserRole.Rep));
        await c.Create(new CreateActivityRequest(ActivityType.Call, "Intro", DateTime.UtcNow.AddMinutes(-5), null, a.Id), default);
        await c.Create(new CreateActivityRequest(ActivityType.Note, "Remember", null, null, b.Id), default);
        db.Leads.Single(l => l.Id == a.Id).FirstContactedAt.Should().NotBeNull();
        db.Leads.Single(l => l.Id == b.Id).FirstContactedAt.Should().BeNull();
    }

    [Fact]
    public async Task Logging_an_activity_refreshes_the_deal_but_a_future_meeting_does_not_count_as_activity_yet()
    {
        var db = NewDb(); var stages = SeedStages(db);
        var deal = new Deal { OrganizationId = Org, OwnerId = Id(1), Number = "DL-1", Name = "Acme", StageId = stages[0].Id }; db.Deals.Add(deal); await db.SaveChangesAsync();
        var c = new ActivitiesController(db, User(Id(1), UserRole.Rep));
        await c.Create(new CreateActivityRequest(ActivityType.Meeting, "Next week", DateTime.UtcNow.AddDays(7), deal.Id, null), default);
        db.Deals.Single().LastActivityAt.Should().BeNull();
        await c.Create(new CreateActivityRequest(ActivityType.Email, "Sent proposal", DateTime.UtcNow.AddMinutes(-1), deal.Id, null), default);
        db.Deals.Single().LastActivityAt.Should().NotBeNull();
    }

    [Fact]
    public async Task Activities_cannot_be_linked_across_organisations_and_listing_is_tenant_and_owner_scoped()
    {
        var db = NewDb();
        var foreign = new Lead { OrganizationId = Other, OwnerId = Id(1), FirstName = "a", LastName = "b" }; db.Leads.Add(foreign);
        db.Activities.AddRange(new Activity { OrganizationId = Org, OwnerId = Id(1), Subject = "mine", Type = ActivityType.Call, OccurredAt = DateTime.UtcNow },
                               new Activity { OrganizationId = Org, OwnerId = Id(2), Subject = "theirs", Type = ActivityType.Call, OccurredAt = DateTime.UtcNow },
                               new Activity { OrganizationId = Other, OwnerId = Id(1), Subject = "foreign", Type = ActivityType.Call, OccurredAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        var c = new ActivitiesController(db, User(Id(1), UserRole.Rep));
        await FluentActions.Awaiting(() => c.Create(new CreateActivityRequest(ActivityType.Call, "x", null, null, foreign.Id), default)).Should().ThrowAsync<NotFoundException>();
        (await c.List(new ActivityQuery(), default)).Items.Select(a => a.Subject).Should().Equal("mine");
    }
}

public class QuoteDecisionAndProductTests
{
    static QuotesController Quotes(Safqa.Infrastructure.SafqaDbContext db, ICurrentUser me) => new(db, me, null!, new ConfigurationBuilder().Build());
    static Quote Pending(Guid owner, decimal discount = 10) => new()
    { OrganizationId = Org, OwnerId = owner, Number = "QT-1", DealId = Guid.NewGuid(), Status = QuoteStatus.PendingApproval, Total = 100, Lines = [new QuoteLine { Description = "x", Quantity = 1, UnitPrice = 100, DiscountPct = discount, VatRate = 15 }] };

    [Fact]
    public async Task A_manager_rejects_a_pending_quote_with_a_reason_and_the_reason_is_stored()
    {
        var db = NewDb(); var q = Pending(Id(1)); db.Quotes.Add(q); await db.SaveChangesAsync();
        var res = await Quotes(db, User(Id(7), UserRole.Manager)).Reject(q.Id, new RejectQuoteRequest("  Discount too high "), default);
        res.Status.Should().Be(QuoteStatus.Rejected);
        var saved = db.Quotes.Single(); saved.RejectionReason.Should().Be("Discount too high"); saved.RejectedBy.Should().Be(Id(7)); saved.RejectedAt.Should().NotBeNull();
    }

    [Fact]
    public async Task Only_pending_quotes_can_be_rejected_or_approved()
    {
        var db = NewDb(); var q = Pending(Id(1)); q.Status = QuoteStatus.Approved; db.Quotes.Add(q); await db.SaveChangesAsync();
        var c = Quotes(db, User(Id(7), UserRole.Admin));
        await FluentActions.Awaiting(() => c.Reject(q.Id, new RejectQuoteRequest("x"), default)).Should().ThrowAsync<ConflictException>();
        await FluentActions.Awaiting(() => c.Approve(q.Id, default)).Should().ThrowAsync<ConflictException>();
    }

    [Fact]
    public async Task A_manager_cannot_decide_on_their_own_quote_but_an_admin_can()
    {
        var db = NewDb(); var q = Pending(Id(7)); db.Quotes.Add(q); await db.SaveChangesAsync();
        await FluentActions.Awaiting(() => Quotes(db, User(Id(7), UserRole.Manager)).Reject(q.Id, new RejectQuoteRequest("x"), default)).Should().ThrowAsync<DomainRuleException>();
        (await Quotes(db, User(Id(7), UserRole.Admin)).Reject(q.Id, new RejectQuoteRequest("x"), default)).Status.Should().Be(QuoteStatus.Rejected);
    }

    [Fact]
    public async Task A_manager_cannot_approve_a_discount_above_their_own_limit()
    {
        var db = NewDb(); var q = Pending(Id(1), discount: 30); db.Quotes.Add(q);
        db.Profiles.Add(new UserProfile { Id = Id(7), OrganizationId = Org, FullName = "m", Role = UserRole.Manager, DiscountLimitPct = 20 }); await db.SaveChangesAsync();
        var ex = await FluentActions.Awaiting(() => Quotes(db, User(Id(7), UserRole.Manager)).Approve(q.Id, default)).Should().ThrowAsync<DomainRuleException>();
        ex.Which.Code.Should().Be("FORBIDDEN");
        db.Profiles.Single().DiscountLimitPct = 40; await db.SaveChangesAsync();
        (await Quotes(db, User(Id(7), UserRole.Manager)).Approve(q.Id, default)).Status.Should().Be(QuoteStatus.Approved);
    }

    [Fact]
    public async Task Another_organisations_quote_cannot_be_decided()
    {
        var db = NewDb(); var q = Pending(Id(1)); q.OrganizationId = Guid.Parse("00000000-0000-0000-0000-0000000000b2"); db.Quotes.Add(q); await db.SaveChangesAsync();
        await FluentActions.Awaiting(() => Quotes(db, User(Id(7), UserRole.Admin)).Reject(q.Id, new RejectQuoteRequest("x"), default)).Should().ThrowAsync<NotFoundException>();
    }

    [Fact]
    public async Task Updating_a_product_enforces_unique_skus_per_organisation_and_never_touches_issued_quote_lines()
    {
        var db = NewDb();
        var a = new Product { OrganizationId = Org, Name = "A", Sku = "A-1", UnitPrice = 100 }; var b = new Product { OrganizationId = Org, Name = "B", Sku = "B-1", UnitPrice = 50 };
        var line = new QuoteLine { Description = "A", ProductId = a.Id, Quantity = 1, UnitPrice = 100, VatRate = 15 };
        db.AddRange(a, b, line); await db.SaveChangesAsync();
        var c = new ProductsController(db, User(Id(7), UserRole.Manager));
        await FluentActions.Awaiting(() => c.Update(b.Id, new UpdateProductRequest("B", "A-1", 50, "SAR", 15, true), default)).Should().ThrowAsync<ConflictException>();
        var updated = await c.Update(a.Id, new UpdateProductRequest("A2", "A-1", 120, "sar", 5, false), default);
        updated.IsActive.Should().BeFalse(); updated.Currency.Should().Be("SAR");
        db.QuoteLines.Single().UnitPrice.Should().Be(100);        // issued quotes keep their own price snapshot
        (await c.List(default)).Select(p => p.Name).Should().Equal("B");   // deactivated products leave the quote-builder catalogue
    }
}

public class ExternalLoginCodeTests
{
    [Fact]
    public void A_code_works_exactly_once()
    {
        var codes = new ExternalLoginCodes(); var user = Guid.NewGuid(); var code = codes.Create(user);
        codes.Redeem(code).Should().Be(user); codes.Redeem(code).Should().BeNull();
    }

    [Fact]
    public void A_code_expires_after_60_seconds_and_unknown_codes_are_rejected()
    {
        var t = new DateTime(2027, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        var codes = new ExternalLoginCodes(() => t); var code = codes.Create(Guid.NewGuid());
        t = t.AddSeconds(61);
        codes.Redeem(code).Should().BeNull(); codes.Redeem("nope").Should().BeNull();
    }

    [Fact]
    public void Codes_are_unguessable_and_url_safe()
    {
        var codes = new ExternalLoginCodes(); var set = Enumerable.Range(0, 50).Select(_ => codes.Create(Guid.NewGuid())).ToHashSet();
        set.Should().HaveCount(50); set.Should().OnlyContain(c => c.Length >= 43 && !c.Contains('+') && !c.Contains('/') && !c.Contains('='));
    }

    [Fact]
    public void Providers_are_offered_only_when_fully_configured_and_half_configured_is_rejected()
    {
        IConfiguration Cfg(params (string, string)[] kv) => new ConfigurationBuilder().AddInMemoryCollection(kv.Select(x => new KeyValuePair<string, string?>(x.Item1, x.Item2))).Build();
        ExternalProviders.Enabled(Cfg()).Should().BeEmpty();
        ExternalProviders.Enabled(Cfg(("Auth:Google:ClientId", "id"), ("Auth:Google:ClientSecret", "s"))).Should().Equal("google");
        ExternalProviders.SchemeFor("github", Cfg()).Should().BeNull();
        ExternalProviders.SchemeFor("unknown", Cfg(("Auth:Google:ClientId", "id"), ("Auth:Google:ClientSecret", "s"))).Should().BeNull();
        FluentActions.Invoking(() => ExternalProviders.Validate(Cfg(("Auth:GitHub:ClientId", "id")))).Should().Throw<InvalidOperationException>();
    }
}
