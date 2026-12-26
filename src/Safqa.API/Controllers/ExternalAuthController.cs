using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Safqa.Infrastructure;
namespace Safqa.API.Controllers;

/// Sign in with Google / GitHub. There is NO self-registration: an external identity can only sign in as an EXISTING, ACTIVE user,
/// found either by a previously linked provider id or by the provider's VERIFIED e-mail (which then links the identity).
[ApiController, Route("api/v1/auth/external")]
public class ExternalAuthController(IConfiguration cfg, UserManager<IdentityUser<Guid>> um, SafqaDbContext db, TokenService ts,
    IOptions<AppOptions> app, ExternalLoginCodes codes, ILogger<ExternalAuthController> log) : ControllerBase
{
    string Front => app.Value.FrontendBaseUrl.TrimEnd('/');

    [HttpGet("providers"), AllowAnonymous]
    public string[] Providers() => ExternalProviders.Enabled(cfg);

    [HttpGet("{provider}/start"), AllowAnonymous, EnableRateLimiting("auth")]
    public IActionResult Start(string provider)
    {
        var scheme = ExternalProviders.SchemeFor(provider, cfg);
        if (scheme is null) return NotFound();
        return Challenge(new AuthenticationProperties { RedirectUri = $"/api/v1/auth/external/{provider.ToLowerInvariant()}/callback" }, scheme);
    }

    [HttpGet("{provider}/callback"), AllowAnonymous]
    public async Task<IActionResult> Callback(string provider, CancellationToken ct)
    {
        var scheme = ExternalProviders.SchemeFor(provider, cfg);
        if (scheme is null) return NotFound();
        if (string.IsNullOrEmpty(Front)) return Problem("App:FrontendBaseUrl is not configured.", statusCode: 503);

        var result = await HttpContext.AuthenticateAsync(ExternalProviders.CookieScheme);
        await HttpContext.SignOutAsync(ExternalProviders.CookieScheme);          // the temporary cookie is single use
        if (!result.Succeeded || result.Principal is null) return Redirect($"{Front}/login?error=external_failed");

        var key = result.Principal.FindFirstValue(ClaimTypes.NameIdentifier);
        var email = result.Principal.FindFirstValue(ClaimTypes.Email);
        var verified = string.Equals(result.Principal.FindFirstValue("email_verified"), "true", StringComparison.OrdinalIgnoreCase);
        if (string.IsNullOrEmpty(key)) return Redirect($"{Front}/login?error=external_failed");

        var user = await um.FindByLoginAsync(scheme, key);
        if (user is null && verified && !string.IsNullOrWhiteSpace(email) && await um.FindByEmailAsync(email) is { } candidate)
        {
            if ((await um.AddLoginAsync(candidate, new UserLoginInfo(scheme, key, scheme))).Succeeded) user = candidate;
        }
        if (user is null) { log.LogInformation("External sign-in via {Provider} found no matching account", scheme); return Redirect($"{Front}/login?error=no_account"); }

        var profile = await db.Profiles.FirstOrDefaultAsync(x => x.Id == user.Id, ct);
        if (profile is null || !profile.IsActive || await um.IsLockedOutAsync(user)) return Redirect($"{Front}/login?error=account_disabled");

        log.LogInformation("External sign-in via {Provider} succeeded for user {UserId}", scheme, user.Id);
        return Redirect($"{Front}/auth/callback?code={Uri.EscapeDataString(codes.Create(user.Id))}");
    }

    [HttpPost("exchange"), AllowAnonymous, EnableRateLimiting("auth")]
    public async Task<IActionResult> Exchange(ExchangeCodeRequest r, CancellationToken ct)
    {
        IActionResult invalid = Unauthorized(new ProblemDetails { Status = 401, Title = "INVALID_CODE", Detail = "The sign-in code is invalid or has expired." });
        if (codes.Redeem(r.Code) is not { } userId) return invalid;
        var u = await um.FindByIdAsync(userId.ToString());
        var p = await db.Profiles.FirstOrDefaultAsync(x => x.Id == userId, ct);
        if (u is null || p is null || !p.IsActive || await um.IsLockedOutAsync(u)) return invalid;
        var rt = ts.NewRefresh(u.Id, out var raw);
        db.RefreshTokens.Add(rt);
        await db.SaveChangesAsync(ct);
        RefreshCookie.Set(HttpContext, raw, rt.ExpiresAt);
        return Ok(new AuthResponse(ts.CreateAccess(u, p), "", new UserDto(u.Id, u.Email!, p.FullName, p.Role, p.OrganizationId)));
    }
}
