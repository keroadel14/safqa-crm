using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Safqa.API;
using Safqa.Application;
using Safqa.Domain;
using static Safqa.UnitTests.TestHelpers;
namespace Safqa.UnitTests;

public class TenantIsolationTests
{
    static readonly Guid OtherOrg = Guid.Parse("00000000-0000-0000-0000-0000000000b2");

    [Fact]
    public async Task ScopedTo_never_returns_another_organisations_rows_and_reps_only_see_their_own()
    {
        var db = NewDb();
        db.Leads.AddRange(
            new Lead { OrganizationId = Org, OwnerId = Id(1), FirstName = "mine" },
            new Lead { OrganizationId = Org, OwnerId = Id(2), FirstName = "colleague" },
            new Lead { OrganizationId = OtherOrg, OwnerId = Id(1), FirstName = "foreign" });
        await db.SaveChangesAsync();

        (await db.Leads.ScopedTo(User(Id(1), UserRole.Rep)).Select(l => l.FirstName).ToListAsync()).Should().BeEquivalentTo("mine");
        (await db.Leads.ScopedTo(User(Id(9), UserRole.Manager)).Select(l => l.FirstName).ToListAsync()).Should().BeEquivalentTo("mine", "colleague");
    }

    [Fact]
    public async Task Audit_entries_carry_the_organisation_of_the_audited_record()
    {
        var db = NewDb();
        db.Leads.Add(new Lead { OrganizationId = OtherOrg, FirstName = "x" });
        db.Deals.Add(new Deal { OrganizationId = Org, Name = "d", Number = "DL-1", StageId = Guid.NewGuid() });
        await db.SaveChangesAsync();
        (await db.AuditLogs.Where(a => a.EntityType == "Lead").SingleAsync()).OrganizationId.Should().Be(OtherOrg);
        (await db.AuditLogs.Where(a => a.EntityType == "Deal").SingleAsync()).OrganizationId.Should().Be(Org);
        (await db.AuditLogs.Where(a => a.OrganizationId == Org).CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task Converting_a_lead_cannot_merge_into_another_organisations_company_or_contact()
    {
        var db = NewDb(); var stages = SeedStages(db);
        var lead = new Lead { OrganizationId = Org, OwnerId = Id(1), FirstName = "O", LastName = "F", Email = "o@acme.example", Status = LeadStatus.Qualified };
        var foreignCompany = new Company { OrganizationId = OtherOrg, Name = "Foreign" };
        var foreignContact = new Contact { OrganizationId = OtherOrg, FirstName = "F", LastName = "C" };
        db.AddRange(lead, foreignCompany, foreignContact); await db.SaveChangesAsync();
        var handler = new ConvertLeadHandler(db, User(Id(1), UserRole.Rep));

        await FluentActions.Awaiting(() => handler.Handle(new ConvertLeadCommand(lead.Id, new ContactChoice(MergeMode.New, null), new CompanyChoice(MergeMode.Merge, foreignCompany.Id, null), null), default))
            .Should().ThrowAsync<NotFoundException>();
        await FluentActions.Awaiting(() => handler.Handle(new ConvertLeadCommand(lead.Id, new ContactChoice(MergeMode.Merge, foreignContact.Id), new CompanyChoice(MergeMode.New, null, "New"), null), default))
            .Should().ThrowAsync<NotFoundException>();
    }
}
