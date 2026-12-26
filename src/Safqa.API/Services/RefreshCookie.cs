namespace Safqa.API;

/// The refresh token lives ONLY in an HttpOnly cookie (never readable by JavaScript, never in a response body).
/// SameSite=Strict + Path=/api/v1/auth keep it away from every other request, and the endpoints that use it additionally
/// require the custom header `X-Requested-With: orvex` (a cross-site form or image request cannot set it).
public static class RefreshCookie
{
    public const string Name = "orvex_rt";
    public const string CsrfHeader = "X-Requested-With";
    public const string CsrfValue = "orvex";

    public static bool CsrfOk(HttpRequest r) => r.Headers[CsrfHeader] == CsrfValue;
    public static string? Read(HttpRequest r) => r.Cookies[Name];

    public static void Set(HttpContext? ctx, string rawToken, DateTime expiresUtc)
    {
        if (ctx is null) return;
        var dev = ctx.RequestServices.GetService<IHostEnvironment>()?.IsDevelopment() == true;
        ctx.Response.Cookies.Append(Name, rawToken, new CookieOptions
        {
            HttpOnly = true, Secure = !dev, SameSite = SameSiteMode.Strict, Path = "/api/v1/auth", Expires = new DateTimeOffset(DateTime.SpecifyKind(expiresUtc, DateTimeKind.Utc))
        });
    }

    public static void Clear(HttpContext? ctx)
    {
        if (ctx is null) return;
        var dev = ctx.RequestServices.GetService<IHostEnvironment>()?.IsDevelopment() == true;
        ctx.Response.Cookies.Delete(Name, new CookieOptions { HttpOnly = true, Secure = !dev, SameSite = SameSiteMode.Strict, Path = "/api/v1/auth" });
    }
}
