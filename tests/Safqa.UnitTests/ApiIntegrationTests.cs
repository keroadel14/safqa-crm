using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Safqa.Domain;
using Safqa.Infrastructure;
namespace Safqa.UnitTests;

/// Boots the REAL application (all middleware, auth, rate limiting, EF migrations) against a throw-away PostgreSQL database.
/// Skipped unless TEST_POSTGRES_CONNECTION is set (CI provides it). Needs the EF migrations to match the model:
/// run `dotnet ef migrations add ...` after any model change, otherwise these tests fail on missing columns - on purpose.
public sealed class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    string? admin, dbName;
    public static bool Enabled => !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("TEST_POSTGRES_CONNECTION"));

    public async Task InitializeAsync()
    {
        if (!Enabled) return;
        admin = Environment.GetEnvironmentVariable("TEST_POSTGRES_CONNECTION")!;
        dbName = "safqa_api_" + Guid.NewGuid().ToString("N");
        await using (var c = new NpgsqlConnection(admin)) { await c.OpenAsync(); await using var cmd = new NpgsqlCommand($"CREATE DATABASE \"{dbName}\"", c); await cmd.ExecuteNonQueryAsync(); }
        // Program.cs reads configuration while building, so environment variables (not WebApplicationFactory callbacks) are the reliable override.
        Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Development");
        Environment.SetEnvironmentVariable("ConnectionStrings__Default", new NpgsqlConnectionStringBuilder(admin) { Database = dbName }.ConnectionString);
        Environment.SetEnvironmentVariable("Jwt__Key", "integration-test-signing-key-0123456789-abcdef");
        Environment.SetEnvironmentVariable("Seed__Demo", "true");
        Environment.SetEnvironmentVariable("Email__Provider", "none");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder) => builder.UseEnvironment("Development");

    async Task IAsyncLifetime.DisposeAsync()
    {
        await base.DisposeAsync();
        if (admin is null) return;
        NpgsqlConnection.ClearAllPools();
        await using var c = new NpgsqlConnection(admin); await c.OpenAsync();
        await using var cmd = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{dbName}\" WITH (FORCE)", c); await cmd.ExecuteNonQueryAsync();
    }

    /// Waits until the background initialiser (migrations + demo seed) has finished.
    public async Task WaitUntilReady()
    {
        using var c = CreateClient();
        for (var i = 0; i < 60; i++) { if ((await c.GetAsync("/health/ready")).IsSuccessStatusCode) return; await Task.Delay(1000); }
        throw new TimeoutException("API never became ready (check that the EF migrations match the model).");
    }
}

public class ApiIntegrationTests(ApiFactory f) : IClassFixture<ApiFactory>
{
    const string AdminEmail = "admin@safqa.com", AdminPassword = "Safqa@Admin2026!";   // public demo account, seeded because Seed:Demo=true
    static readonly Guid OrgB = Guid.Parse("00000000-0000-0000-0000-0000000000b2");

    HttpClient Client() => f.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false });

    static string? CookieValue(HttpResponseMessage r) =>
        r.Headers.TryGetValues("Set-Cookie", out var v) ? v.FirstOrDefault(x => x.StartsWith("orvex_rt="))?.Split(';')[0].Substring("orvex_rt=".Length) : null;
    static string? SetCookieHeader(HttpResponseMessage r) => r.Headers.TryGetValues("Set-Cookie", out var v) ? v.FirstOrDefault(x => x.StartsWith("orvex_rt=")) : null;

    async Task<(HttpClient Client, string Cookie)> SignIn(string email, string password)
    {
        await f.WaitUntilReady();
        var c = Client();
        var res = await c.PostAsJsonAsync("/api/v1/auth/login", new { email, password });
        res.StatusCode.Should().Be(HttpStatusCode.OK, await res.Content.ReadAsStringAsync());
        var token = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return (c, CookieValue(res)!);
    }

    async Task<(HttpClient Client, Guid UserId)> SignInAsOrganisationB()
    {
        await f.WaitUntilReady();
        using (var scope = f.Services.CreateScope())
        {
            var um = scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser<Guid>>>(); var db = scope.ServiceProvider.GetRequiredService<SafqaDbContext>();
            if (await um.FindByEmailAsync("bob@other.example") is null)
            {
                var u = new IdentityUser<Guid> { Id = Guid.NewGuid(), UserName = "bob@other.example", Email = "bob@other.example" };
                (await um.CreateAsync(u, "Other@Passw0rd1")).Succeeded.Should().BeTrue();
                db.Profiles.Add(new UserProfile { Id = u.Id, OrganizationId = OrgB, FullName = "Bob", Role = UserRole.Admin, IsActive = true });
                await db.SaveChangesAsync();
            }
        }
        var (c, _) = await SignIn("bob@other.example", "Other@Passw0rd1");
        return (c, Guid.Empty);
    }

    [PostgresFact]
    public async Task Protected_endpoints_reject_anonymous_requests()
    {
        await f.WaitUntilReady(); var c = Client();
        foreach (var path in new[] { "/api/v1/leads", "/api/v1/deals/board", "/api/v1/quotes", "/api/v1/tasks", "/api/v1/activities", "/api/v1/products", "/api/v1/products/manage", "/api/v1/admin/users", "/api/v1/admin/audit-logs", "/api/v1/dashboard/overview", "/api/v1/auth/me" })
            (await c.GetAsync(path)).StatusCode.Should().Be(HttpStatusCode.Unauthorized, path);
    }

    [PostgresFact]
    public async Task Health_probes_and_security_headers_work_and_expose_nothing_sensitive()
    {
        await f.WaitUntilReady(); var c = Client();
        var live = await c.GetAsync("/health/live"); live.StatusCode.Should().Be(HttpStatusCode.OK);
        (await live.Content.ReadAsStringAsync()).Should().Be("{\"status\":\"ok\"}");
        live.Headers.GetValues("X-Content-Type-Options").Should().Contain("nosniff");
        live.Headers.GetValues("X-Frame-Options").Should().Contain("DENY");
        (await c.GetAsync("/health/ready")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [PostgresFact]
    public async Task Login_sets_an_HttpOnly_strict_cookie_and_never_returns_the_refresh_token_in_the_body()
    {
        await f.WaitUntilReady(); var c = Client();
        var res = await c.PostAsJsonAsync("/api/v1/auth/login", new { email = AdminEmail, password = AdminPassword });
        res.StatusCode.Should().Be(HttpStatusCode.OK);
        var header = SetCookieHeader(res)!.ToLowerInvariant();
        header.Should().Contain("httponly").And.Contain("samesite=strict").And.Contain("path=/api/v1/auth");
        (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("refreshToken").GetString().Should().BeEmpty();
        var wrong = await c.PostAsJsonAsync("/api/v1/auth/login", new { email = AdminEmail, password = "wrong" });
        wrong.StatusCode.Should().Be(HttpStatusCode.Unauthorized); SetCookieHeader(wrong).Should().BeNull();
    }

    [PostgresFact]
    public async Task Refresh_needs_the_csrf_header_rotates_the_cookie_and_refuses_the_old_one()
    {
        var (_, cookie) = await SignIn(AdminEmail, AdminPassword); var c = Client();
        HttpRequestMessage Req(string cookie, bool csrf) { var r = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/refresh"); r.Headers.Add("Cookie", $"orvex_rt={cookie}"); if (csrf) r.Headers.Add("X-Requested-With", "orvex"); return r; }

        (await c.SendAsync(Req(cookie, csrf: false))).StatusCode.Should().Be(HttpStatusCode.BadRequest);          // cross-site requests cannot set the header
        var ok = await c.SendAsync(Req(cookie, csrf: true)); ok.StatusCode.Should().Be(HttpStatusCode.OK);
        var rotated = CookieValue(ok); rotated.Should().NotBeNullOrEmpty().And.NotBe(cookie);
        (await c.SendAsync(Req(cookie, csrf: true))).StatusCode.Should().Be(HttpStatusCode.Unauthorized);          // the previous cookie is dead
        (await c.SendAsync(Req(rotated!, csrf: true))).StatusCode.Should().Be(HttpStatusCode.OK);                  // a benign double-submit does not burn the family
    }

    [PostgresFact]
    public async Task Logout_revokes_the_session()
    {
        var (_, cookie) = await SignIn(AdminEmail, AdminPassword); var c = Client();
        var logout = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/logout"); logout.Headers.Add("Cookie", $"orvex_rt={cookie}"); logout.Headers.Add("X-Requested-With", "orvex");
        (await c.SendAsync(logout)).StatusCode.Should().Be(HttpStatusCode.NoContent);
        var refresh = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/refresh"); refresh.Headers.Add("Cookie", $"orvex_rt={cookie}"); refresh.Headers.Add("X-Requested-With", "orvex");
        (await c.SendAsync(refresh)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [PostgresFact]
    public async Task Forgot_password_answers_identically_for_known_and_unknown_addresses()
    {
        await f.WaitUntilReady(); var c = Client();
        var known = await c.PostAsJsonAsync("/api/v1/auth/forgot-password", new { email = AdminEmail });
        var unknown = await c.PostAsJsonAsync("/api/v1/auth/forgot-password", new { email = "nobody@nowhere.example" });
        known.StatusCode.Should().Be(HttpStatusCode.OK); unknown.StatusCode.Should().Be(HttpStatusCode.OK);
        (await known.Content.ReadAsStringAsync()).Should().Be(await unknown.Content.ReadAsStringAsync());
    }

    [PostgresFact]
    public async Task Another_organisation_cannot_read_change_export_or_download_this_organisations_data()
    {
        var (a, _) = await SignIn(AdminEmail, AdminPassword);
         var created = await a.PostAsJsonAsync("/api/v1/leads", new { firstName = "Zed", lastName = "Alpha", companyName = "AlphaCo", email = "zed@alphaco.example", source = "Website" });
        var leadId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

        Guid quoteId;
        using (var scope = f.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafqaDbContext>();
            var deal = await db.Deals.FirstAsync(d => d.OrganizationId == Tenant.DefaultOrgId);
            var q = new Quote { OrganizationId = Tenant.DefaultOrgId, Number = "QT-ISO-1", DealId = deal.Id, Status = QuoteStatus.PendingApproval, Total = 100 };
            db.Quotes.Add(q); await db.SaveChangesAsync(); quoteId = q.Id;
        }

        var (b, _) = await SignInAsOrganisationB();
        (await b.GetStringAsync("/api/v1/leads")).Should().NotContain("Zed").And.NotContain("AlphaCo");                // list
        (await b.PutAsJsonAsync($"/api/v1/leads/{leadId}/status", new { status = "Contacted" })).StatusCode.Should().Be(HttpStatusCode.NotFound);   // update
        (await b.GetAsync($"/api/v1/quotes/{quoteId}/pdf")).StatusCode.Should().Be(HttpStatusCode.NotFound);                                            // download
        (await b.PostAsync($"/api/v1/quotes/{quoteId}/approve", null)).StatusCode.Should().Be(HttpStatusCode.NotFound);                                  // approve
        (await b.PostAsJsonAsync("/api/v1/quotes/" + quoteId + "/reject", new { reason = "x" })).StatusCode.Should().Be(HttpStatusCode.NotFound);        // reject
        (await b.GetStringAsync("/api/v1/leads/export")).Should().NotContain("Zed");                                                                      // export
        (await b.GetStringAsync("/api/v1/quotes")).Should().NotContain("QT-ISO-1");
        (await b.PostAsJsonAsync("/api/v1/tasks", new { title = "x", dueAt = DateTime.UtcNow.AddDays(1), leadId })).StatusCode.Should().Be(HttpStatusCode.NotFound);   // link a task
        var audit = await b.GetFromJsonAsync<JsonElement>("/api/v1/admin/audit-logs");
        audit.GetProperty("items").GetArrayLength().Should().Be(0);                                                                                       // tenant-scoped audit trail
        (await a.GetStringAsync("/api/v1/leads")).Should().Contain("Zed");                                                                                // and the owner still sees it
    }
}
