using System.Collections.Concurrent;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.OAuth;
namespace Safqa.API;

/// Which external sign-in providers are configured, and provider-specific claim handling.
/// Only providers whose e-mail ownership we can verify are offered: Google (verified_email) and GitHub (primary + verified e-mail).
public static class ExternalProviders
{
    public const string CookieScheme = "External";

    public static bool IsConfigured(IConfiguration cfg, string name) =>
        !string.IsNullOrWhiteSpace(cfg[$"Auth:{name}:ClientId"]) && !string.IsNullOrWhiteSpace(cfg[$"Auth:{name}:ClientSecret"]);

    /// Authentication scheme name for a URL segment ("google" -> "Google"), or null when unknown / not configured.
    public static string? SchemeFor(string provider, IConfiguration cfg) => provider.ToLowerInvariant() switch
    {
        "google" when IsConfigured(cfg, "Google") => "Google",
        "github" when IsConfigured(cfg, "GitHub") => "GitHub",
        _ => null
    };

    public static string[] Enabled(IConfiguration cfg) =>
        new[] { ("google", "Google"), ("github", "GitHub") }.Where(p => IsConfigured(cfg, p.Item2)).Select(p => p.Item1).ToArray();

    /// Half-configured providers (id without secret or vice versa) are a deployment mistake: stop at startup.
    public static void Validate(IConfiguration cfg)
    {
        foreach (var name in new[] { "Google", "GitHub" })
        {
            var id = !string.IsNullOrWhiteSpace(cfg[$"Auth:{name}:ClientId"]); var secret = !string.IsNullOrWhiteSpace(cfg[$"Auth:{name}:ClientSecret"]);
            if (id != secret) throw new InvalidOperationException($"Auth:{name} needs both ClientId and ClientSecret (or neither).");
        }
    }

    /// GitHub's public profile e-mail is not verified. Replace it with the PRIMARY, VERIFIED address from /user/emails (or none).
    public static async Task GitHubVerifiedEmail(OAuthCreatingTicketContext ctx)
    {
        if (ctx.Identity is null) return;
        foreach (var c in ctx.Identity.FindAll(ClaimTypes.Email).ToList()) ctx.Identity.RemoveClaim(c);
        using var req = new HttpRequestMessage(HttpMethod.Get, "https://api.github.com/user/emails");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", ctx.AccessToken);
        req.Headers.UserAgent.ParseAdd("orvex-crm");
        req.Headers.Accept.ParseAdd("application/vnd.github+json");
        using var res = await ctx.Backchannel.SendAsync(req, ctx.HttpContext.RequestAborted);
        if (!res.IsSuccessStatusCode) return;
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync(ctx.HttpContext.RequestAborted));
        foreach (var e in doc.RootElement.EnumerateArray())
        {
            if (e.TryGetProperty("primary", out var primary) && primary.GetBoolean() && e.TryGetProperty("verified", out var verified) && verified.GetBoolean()
                && e.TryGetProperty("email", out var mail) && mail.GetString() is { Length: > 0 } address)
            {
                ctx.Identity.AddClaim(new Claim(ClaimTypes.Email, address));
                ctx.Identity.AddClaim(new Claim("email_verified", "true"));
                break;
            }
        }
    }
}

/// One-time, 60-second codes that carry a successful external sign-in from the API callback to the SPA,
/// so tokens never appear in a URL. In-memory => valid for a single API instance (documented limitation).
public class ExternalLoginCodes(Func<DateTime>? now = null)
{
    readonly ConcurrentDictionary<string, (Guid User, DateTime Expires)> map = new();
    readonly Func<DateTime> clock = now ?? (() => DateTime.UtcNow);
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(60);

    public string Create(Guid userId)
    {
        var t = clock();
        foreach (var kv in map.Where(k => k.Value.Expires <= t)) map.TryRemove(kv.Key, out _);
        var code = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        map[code] = (userId, t + Lifetime);
        return code;
    }

    /// Single use: TryRemove is atomic, so two concurrent redeems cannot both succeed.
    public Guid? Redeem(string code) => map.TryRemove(code, out var v) && v.Expires > clock() ? v.User : null;
}
