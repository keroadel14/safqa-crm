using System.Text.RegularExpressions;
using FluentAssertions;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using Safqa.API;
using Safqa.API.Controllers;
using Safqa.Application;
using Safqa.Domain;
using Safqa.Infrastructure;
namespace Safqa.UnitTests;

/// Runs the real AuthController + ASP.NET Core Identity token provider against an EF InMemory store.
/// (Refresh-token rotation uses a PostgreSQL conditional UPDATE and needs a real-PostgreSQL integration test.)
public class PasswordResetTests
{
    const string OldPw = "Old@Passw0rd!", NewPw = "New@Passw0rd!";

    sealed class Env : IDisposable
    {
        public ServiceProvider Root; public IServiceScope Scope; public SafqaDbContext Db; public UserManager<IdentityUser<Guid>> Um;
        public Mock<IEmailService> Email = new(); public List<string> Bodies = [];
        public AuthController Ctl;
        public Env(TimeSpan? lifespan = null)
        {
            var s = new ServiceCollection();
            s.AddLogging(); s.AddDataProtection();
            var name = Guid.NewGuid().ToString();
            s.AddDbContext<SafqaDbContext>(o => o.UseInMemoryDatabase(name));
            s.AddIdentityCore<IdentityUser<Guid>>(o => { o.Password.RequiredLength = 8; o.User.RequireUniqueEmail = true; })
                .AddRoles<IdentityRole<Guid>>().AddEntityFrameworkStores<SafqaDbContext>().AddDefaultTokenProviders();
            s.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = lifespan ?? TimeSpan.FromMinutes(30));
            Root = s.BuildServiceProvider(); Scope = Root.CreateScope();
            Db = Scope.ServiceProvider.GetRequiredService<SafqaDbContext>(); Um = Scope.ServiceProvider.GetRequiredService<UserManager<IdentityUser<Guid>>>();
            Email.Setup(e => e.SendAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
                 .Callback<string, string, string, CancellationToken>((_, _, body, _) => Bodies.Add(body)).Returns(Task.CompletedTask);
            var ts = new TokenService(Options.Create(new JwtOptions { Key = new string('k', 40) }));
            Ctl = new AuthController(Um, Db, ts, new Mock<ICurrentUser>().Object, Email.Object,
                Options.Create(new AppOptions { FrontendBaseUrl = "https://app.example.com" }), NullLogger<AuthController>.Instance);
        }
        public async Task<IdentityUser<Guid>> User(bool active = true)
        {
            var u = new IdentityUser<Guid> { Id = Guid.NewGuid(), UserName = "a@example.com", Email = "a@example.com" };
            (await Um.CreateAsync(u, OldPw)).Succeeded.Should().BeTrue();
            Db.Profiles.Add(new UserProfile { Id = u.Id, OrganizationId = Tenant.DefaultOrgId, FullName = "A", Role = UserRole.Rep, IsActive = active });
            await Db.SaveChangesAsync(); return u;
        }
        public async Task<string> RequestToken()
        {
            await Ctl.ForgotPassword(new ForgotPasswordRequest("a@example.com"), default);
            var m = Regex.Match(Bodies[^1], @"token=([^\s&]+)");
            m.Success.Should().BeTrue(); return Uri.UnescapeDataString(m.Groups[1].Value);
        }
        public void Dispose() { Scope.Dispose(); Root.Dispose(); }
    }

    static string? Title(IActionResult r) => (r as ObjectResult)?.Value is ProblemDetails p ? p.Title : null;

    [Fact]
    public async Task Forgot_password_gives_identical_answer_for_known_and_unknown_email_and_sends_only_for_known()
    {
        using var e = new Env(); await e.User();
        var known = await e.Ctl.ForgotPassword(new ForgotPasswordRequest("a@example.com"), default);
        var unknown = await e.Ctl.ForgotPassword(new ForgotPasswordRequest("nobody@example.com"), default);
        known.Should().BeOfType<OkObjectResult>(); unknown.Should().BeOfType<OkObjectResult>();
        ((OkObjectResult)known).Value!.ToString().Should().Be(((OkObjectResult)unknown).Value!.ToString());
        e.Email.Verify(x => x.SendAsync("a@example.com", It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Once);
        e.Email.Verify(x => x.SendAsync("nobody@example.com", It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Inactive_user_receives_no_reset_email()
    {
        using var e = new Env(); await e.User(active: false);
        await e.Ctl.ForgotPassword(new ForgotPasswordRequest("a@example.com"), default);
        e.Bodies.Should().BeEmpty();
    }

    [Fact]
    public async Task Valid_token_changes_password_and_revokes_all_sessions()
    {
        using var e = new Env(); var u = await e.User();
        e.Db.RefreshTokens.Add(new RefreshToken { UserId = u.Id, TokenHash = "h1", ExpiresAt = DateTime.UtcNow.AddDays(1) }); await e.Db.SaveChangesAsync();
        var token = await e.RequestToken();
        var res = await e.Ctl.ResetPassword(new ResetPasswordRequest("a@example.com", token, NewPw), default);
        res.Should().BeOfType<OkObjectResult>();
        (await e.Um.CheckPasswordAsync(u, NewPw)).Should().BeTrue();
        (await e.Um.CheckPasswordAsync(u, OldPw)).Should().BeFalse();
        (await e.Db.RefreshTokens.SingleAsync()).RevokedAt.Should().NotBeNull();
    }

    [Fact]
    public async Task Invalid_token_is_rejected_and_password_unchanged()
    {
        using var e = new Env(); var u = await e.User();
        var res = await e.Ctl.ResetPassword(new ResetPasswordRequest("a@example.com", "garbage", NewPw), default);
        Title(res).Should().Be("INVALID_OR_EXPIRED_TOKEN");
        (await e.Um.CheckPasswordAsync(u, OldPw)).Should().BeTrue();
    }

    [Fact]
    public async Task Unknown_email_gets_the_same_generic_failure_as_a_bad_token()
    {
        using var e = new Env(); await e.User();
        var res = await e.Ctl.ResetPassword(new ResetPasswordRequest("nobody@example.com", "garbage", NewPw), default);
        Title(res).Should().Be("INVALID_OR_EXPIRED_TOKEN");
    }

    [Fact]
    public async Task Token_cannot_be_reused()
    {
        using var e = new Env(); var u = await e.User();
        var token = await e.RequestToken();
        (await e.Ctl.ResetPassword(new ResetPasswordRequest("a@example.com", token, NewPw), default)).Should().BeOfType<OkObjectResult>();
        var again = await e.Ctl.ResetPassword(new ResetPasswordRequest("a@example.com", token, "Other@Passw0rd1"), default);
        Title(again).Should().Be("INVALID_OR_EXPIRED_TOKEN");
        (await e.Um.CheckPasswordAsync(u, NewPw)).Should().BeTrue();
    }

    [Fact]
    public async Task Expired_token_is_rejected()
    {
        using var e = new Env(TimeSpan.FromSeconds(-1)); await e.User();      // tokens are born already expired
        var token = await e.RequestToken();
        Title(await e.Ctl.ResetPassword(new ResetPasswordRequest("a@example.com", token, NewPw), default)).Should().Be("INVALID_OR_EXPIRED_TOKEN");
    }

    [Fact]
    public async Task Weak_password_is_rejected_without_consuming_the_token()
    {
        using var e = new Env(); await e.User();
        var token = await e.RequestToken();
        Title(await e.Ctl.ResetPassword(new ResetPasswordRequest("a@example.com", token, "abcdefgh"), default)).Should().Be("WEAK_PASSWORD");
        (await e.Ctl.ResetPassword(new ResetPasswordRequest("a@example.com", token, NewPw), default)).Should().BeOfType<OkObjectResult>();
    }

    [Fact]
    public async Task Using_a_newer_token_invalidates_the_older_outstanding_one()
    {
        using var e = new Env(); await e.User();
        var first = await e.RequestToken(); var second = await e.RequestToken();
        (await e.Ctl.ResetPassword(new ResetPasswordRequest("a@example.com", second, NewPw), default)).Should().BeOfType<OkObjectResult>();
        Title(await e.Ctl.ResetPassword(new ResetPasswordRequest("a@example.com", first, "Third@Passw0rd1"), default)).Should().Be("INVALID_OR_EXPIRED_TOKEN");
    }
}
