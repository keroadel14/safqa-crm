using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Safqa.Application;
using Safqa.Infrastructure;
namespace Safqa.API.Controllers;

[ApiController, Route("api/v1/auth")]
public class AuthController(
    UserManager<IdentityUser<Guid>> um,
    SafqaDbContext db,
    TokenService ts,
    ICurrentUser me,
    IEmailService email,
    IOptions<AppOptions> app,
    ILogger<AuthController> log) : ControllerBase
{
    IActionResult Bad() => Unauthorized(new ProblemDetails { Status = 401, Title = "INVALID_CREDENTIALS", Detail = "Invalid e-mail or password" });

    async Task RevokeAllRefreshTokens(Guid userId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var open = await db.RefreshTokens.Where(x => x.UserId == userId && x.RevokedAt == null).ToListAsync(ct);
        foreach (var t in open) t.RevokedAt = now;
        await db.SaveChangesAsync(ct);
    }

    /// Issues a token pair. When rotating, the old refresh token is claimed with a single conditional UPDATE
    /// (WHERE RevokedAt IS NULL), so two concurrent requests with the same token can never both succeed.
    async Task<AuthResponse?> Issue(IdentityUser<Guid> u, Domain.UserProfile p, CancellationToken ct, Domain.RefreshToken? replace = null)
    {
        var rt = ts.NewRefresh(u.Id, out var raw);
        if (replace is not null)
        {
            var now = DateTime.UtcNow; var newHash = rt.TokenHash;
            var claimed = await db.RefreshTokens
                .Where(x => x.Id == replace.Id && x.RevokedAt == null && x.ExpiresAt > now)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, now).SetProperty(x => x.ReplacedByHash, newHash), ct);
            if (claimed == 0) { await RevokeAllRefreshTokens(u.Id, ct); return null; }   // reuse / race => kill the whole family
        }
        db.RefreshTokens.Add(rt);
        await db.SaveChangesAsync(ct);
        RefreshCookie.Set(HttpContext, raw, rt.ExpiresAt);                 // HttpOnly cookie only; the body never carries the refresh token
        return new AuthResponse(ts.CreateAccess(u, p), "", new UserDto(u.Id, u.Email!, p.FullName, p.Role, p.OrganizationId));
    }

    [HttpPost("login"), AllowAnonymous, EnableRateLimiting("auth")]
    public async Task<IActionResult> Login(LoginRequest r, CancellationToken ct)
    {
        var u = await um.FindByEmailAsync(r.Email);
        if (u is null || await um.IsLockedOutAsync(u)) return Bad();
        if (!await um.CheckPasswordAsync(u, r.Password)) { await um.AccessFailedAsync(u); return Bad(); }
        await um.ResetAccessFailedCountAsync(u);
        var p = await db.Profiles.FirstOrDefaultAsync(x => x.Id == u.Id, ct);
        if (p is null || !p.IsActive) return StatusCode(403, new ProblemDetails { Status = 403, Title = "ACCOUNT_DISABLED", Detail = "Account is disabled" });
        return Ok(await Issue(u, p, ct));
    }

    /// Always answers 200 with the same body, whether or not the e-mail exists, so accounts cannot be enumerated.
    /// The reset token is Identity's data-protection token: bound to the user's security stamp (single use, dies on any
    /// password change) and limited by DataProtectionTokenProviderOptions.TokenLifespan. Nothing reusable is stored or logged.
    [HttpPost("forgot-password"), AllowAnonymous, EnableRateLimiting("forgot-password")]
    public async Task<IActionResult> ForgotPassword(ForgotPasswordRequest r, CancellationToken ct)
    {
        var generic = Ok(new { message = "If an account with that e-mail exists, a password reset link has been sent." });
        var u = await um.FindByEmailAsync(r.Email);
        if (u is null) return generic;
        if (!await db.Profiles.AnyAsync(x => x.Id == u.Id && x.IsActive, ct)) return generic;

        var baseUrl = app.Value.FrontendBaseUrl.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl))
        {
            log.LogWarning("Password reset requested but App:FrontendBaseUrl is not configured; no e-mail sent.");
            return generic;
        }
        try
        {
            var token = await um.GeneratePasswordResetTokenAsync(u);
            var link = $"{baseUrl}/reset-password?email={Uri.EscapeDataString(u.Email!)}&token={Uri.EscapeDataString(token)}";
            await email.SendAsync(u.Email!, "Reset your ORVEX CRM password",
                $"A password reset was requested for your ORVEX CRM account.\n\nOpen this link to choose a new password (valid for a limited time, single use):\n{link}\n\nIf you did not request this, ignore this e-mail.", ct);
            log.LogInformation("Password reset e-mail dispatched for user {UserId}", u.Id);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            log.LogError(ex, "Failed to dispatch password reset e-mail for user {UserId}", u.Id);   // response stays generic
        }
        return generic;
    }

    [HttpPost("reset-password"), AllowAnonymous, EnableRateLimiting("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest r, CancellationToken ct)
    {
        IActionResult invalid = BadRequest(new ProblemDetails { Status = 400, Title = "INVALID_OR_EXPIRED_TOKEN", Detail = "The reset link is invalid or has expired." });
        var u = await um.FindByEmailAsync(r.Email);
        if (u is null) return invalid;
        var profile = await db.Profiles.FirstOrDefaultAsync(x => x.Id == u.Id, ct);
        if (profile is null || !profile.IsActive) return invalid;

        var res = await um.ResetPasswordAsync(u, r.Token, r.NewPassword);   // validates token first, then password policy
        if (!res.Succeeded)
        {
            if (res.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.InvalidToken))) return invalid;
            return BadRequest(new ProblemDetails { Status = 400, Title = "WEAK_PASSWORD", Detail = string.Join(" ", res.Errors.Select(e => e.Description)) });
        }

        await um.SetLockoutEndDateAsync(u, null);
        await um.ResetAccessFailedCountAsync(u);
        db.ActivityLogs.Add(new Domain.ActivityLog { ActorId = u.Id, EntityType = "User", EntityId = u.Id, Action = "PASSWORD_RESET", Description = "Password reset via e-mail link", Timestamp = DateTime.UtcNow });
        await db.SaveChangesAsync(ct);
        await RevokeAllRefreshTokens(u.Id, ct);                                // every existing session ends
        log.LogInformation("Password reset completed for user {UserId}", u.Id);
        return Ok(new { message = "Password has been reset. You can now sign in." });
    }

    [HttpPost("refresh"), AllowAnonymous, EnableRateLimiting("auth")]
    public async Task<IActionResult> Refresh(CancellationToken ct)
    {
        if (!RefreshCookie.CsrfOk(Request)) return BadRequest(new ProblemDetails { Status = 400, Title = "CSRF_HEADER_REQUIRED", Detail = "Missing request header." });
        var raw = RefreshCookie.Read(Request);
        if (string.IsNullOrEmpty(raw)) return Bad();
        var hash = TokenService.Hash(raw);
        var t = await db.RefreshTokens.FirstOrDefaultAsync(x => x.TokenHash == hash, ct);
        if (t is null) { RefreshCookie.Clear(HttpContext); return Bad(); }
        if (t.RevokedAt is not null)
        {
            // Two tabs (or a retry) legitimately present the same cookie within moments of a rotation: answer 401 but do NOT
            // burn the whole session family. A replay later than that window is treated as theft.
            var benignRace = t.ReplacedByHash is not null && DateTime.UtcNow - t.RevokedAt.Value < TimeSpan.FromSeconds(10);
            if (!benignRace) await RevokeAllRefreshTokens(t.UserId, ct);
            RefreshCookie.Clear(HttpContext);
            return Bad();
        }
        if (t.ExpiresAt < DateTime.UtcNow) { RefreshCookie.Clear(HttpContext); return Bad(); }
        var u = await um.FindByIdAsync(t.UserId.ToString());
        var p = await db.Profiles.FirstOrDefaultAsync(x => x.Id == t.UserId, ct);
        if (u is null || p is null || !p.IsActive) { RefreshCookie.Clear(HttpContext); return Bad(); }
        var res = await Issue(u, p, ct, t);
        if (res is null) { RefreshCookie.Clear(HttpContext); return Bad(); }
        return Ok(res);
    }

    [HttpPost("logout"), AllowAnonymous, EnableRateLimiting("auth")]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        if (!RefreshCookie.CsrfOk(Request)) return BadRequest(new ProblemDetails { Status = 400, Title = "CSRF_HEADER_REQUIRED", Detail = "Missing request header." });
        var raw = RefreshCookie.Read(Request);
        if (!string.IsNullOrEmpty(raw))
        {
            var hash = TokenService.Hash(raw);
            var t = await db.RefreshTokens.FirstOrDefaultAsync(x => x.TokenHash == hash && x.RevokedAt == null, ct);
            if (t is not null) { t.RevokedAt = DateTime.UtcNow; await db.SaveChangesAsync(ct); }
        }
        RefreshCookie.Clear(HttpContext);
        return NoContent();
    }

    [HttpGet("me"), Authorize]
    public async Task<ActionResult<UserDto>> Me(CancellationToken ct)
    {
        var u = await um.FindByIdAsync(me.UserId.ToString());
        var p = await db.Profiles.FirstAsync(x => x.Id == me.UserId, ct);
        return new UserDto(me.UserId, u!.Email!, p.FullName, p.Role, p.OrganizationId);
    }
}
