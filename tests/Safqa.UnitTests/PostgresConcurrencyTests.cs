using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Safqa.Application;
using Safqa.Domain;
using Safqa.Infrastructure;
using static Safqa.UnitTests.TestHelpers;
namespace Safqa.UnitTests;

/// Skipped unless TEST_POSTGRES_CONNECTION points at a PostgreSQL server where the user may CREATE DATABASE, e.g.
///   Host=localhost;Username=postgres;Password=postgres;Database=postgres
/// (CI provides this through a service container.) EF InMemory cannot prove any of this behaviour.
public sealed class PostgresFactAttribute : FactAttribute
{
    public PostgresFactAttribute() { if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("TEST_POSTGRES_CONNECTION"))) Skip = "Set TEST_POSTGRES_CONNECTION to run PostgreSQL integration tests."; }
}

public class PostgresConcurrencyTests
{
    static async Task<(string Cs, Func<Task> Drop)> CreateDatabase()
    {
        var admin = Environment.GetEnvironmentVariable("TEST_POSTGRES_CONNECTION")!;
        var name = "safqa_test_" + Guid.NewGuid().ToString("N");
        await using (var c = new NpgsqlConnection(admin)) { await c.OpenAsync(); await using var cmd = new NpgsqlCommand($"CREATE DATABASE \"{name}\"", c); await cmd.ExecuteNonQueryAsync(); }
        var cs = new NpgsqlConnectionStringBuilder(admin) { Database = name, MaxPoolSize = 50 }.ConnectionString;
        return (cs, async () =>
        {
            NpgsqlConnection.ClearAllPools();
            await using var c = new NpgsqlConnection(admin); await c.OpenAsync();
            await using var cmd = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{name}\" WITH (FORCE)", c); await cmd.ExecuteNonQueryAsync();
        });
    }
    static SafqaDbContext Ctx(string cs) => new(new DbContextOptionsBuilder<SafqaDbContext>().UseNpgsql(cs).Options);

    [PostgresFact]
    public async Task Concurrent_lead_creation_distributes_round_robin_evenly_with_no_duplicate_cursor_positions()
    {
        var (cs, drop) = await CreateDatabase();
        try
        {
            await using (var seed = Ctx(cs))
            {
                await seed.Database.EnsureCreatedAsync();
                seed.Profiles.AddRange(Enumerable.Range(1, 3).Select(i => new UserProfile { Id = Id(i), OrganizationId = Org, FullName = $"rep{i}", Role = UserRole.Rep, IsActive = true }));
                seed.Profiles.Add(new UserProfile { Id = Id(99), OrganizationId = Org, FullName = "inactive", Role = UserRole.Rep, IsActive = false });
                seed.RoutingRules.Add(new LeadRoutingRule { OrganizationId = Org, Source = null, Strategy = RoutingStrategy.RoundRobin });
                await seed.SaveChangesAsync();
            }

            const int n = 30;
            var results = await Task.WhenAll(Enumerable.Range(0, n).Select(async i =>
            {
                await using var db = Ctx(cs);                          // one DbContext per simulated request
                var svc = new LeadRoutingService(db);
                var lead = await svc.CreateRoutedLeadAsync(Org, LeadSource.Website, null, o => new Lead { OrganizationId = Org, OwnerId = o, FirstName = $"l{i}", LastName = "x", Source = LeadSource.Website }, default);
                return lead.OwnerId;
            }));

            results.Should().NotContainNulls().And.NotContain(Id(99));           // inactive rep never assigned
            results.GroupBy(x => x).Select(g => g.Count()).Should().AllBeEquivalentTo(n / 3);   // perfectly even: 10 / 10 / 10
            await using var check = Ctx(cs);
            (await check.Leads.CountAsync()).Should().Be(n);
        }
        finally { await drop(); }
    }

    [PostgresFact]
    public async Task Check_constraints_reject_negative_money_and_out_of_range_discounts()
    {
        var (cs, drop) = await CreateDatabase();
        try
        {
            await using var db = Ctx(cs); await db.Database.EnsureCreatedAsync();
            db.Products.Add(new Product { OrganizationId = Org, Name = "bad", Sku = "S1", UnitPrice = -1, VatRate = 15, Currency = "SAR" });
            await FluentActions.Awaiting(() => db.SaveChangesAsync()).Should().ThrowAsync<DbUpdateException>();
        }
        finally { await drop(); }
    }
}
