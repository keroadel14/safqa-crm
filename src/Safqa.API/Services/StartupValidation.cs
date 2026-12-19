using System.Text;
namespace Safqa.API;

/// Fail-fast configuration checks. Invalid security configuration must stop the process, never fall back silently.
public static class StartupValidation
{
    static readonly string[] WeakKeyMarkers = ["dev-only", "change-me", "changeme", "SafqaSecretKey"];

    public static void ValidateJwt(JwtOptions jwt, bool isDevelopment)
    {
        var problems = new List<string>();
        if (string.IsNullOrWhiteSpace(jwt.Key)) problems.Add("Jwt:Key is not configured (set the Jwt__Key environment variable).");
        else
        {
            if (Encoding.UTF8.GetByteCount(jwt.Key) < 32) problems.Add("Jwt:Key must be at least 32 bytes long.");
            if (!isDevelopment && WeakKeyMarkers.Any(m => jwt.Key.Contains(m, StringComparison.OrdinalIgnoreCase)))
                problems.Add("Jwt:Key looks like a placeholder/default value. Generate a random key (e.g. `openssl rand -base64 48`).");
        }
        if (string.IsNullOrWhiteSpace(jwt.Issuer)) problems.Add("Jwt:Issuer is required.");
        if (string.IsNullOrWhiteSpace(jwt.Audience)) problems.Add("Jwt:Audience is required.");
        if (jwt.AccessMinutes is < 1 or > 60) problems.Add("Jwt:AccessMinutes must be between 1 and 60.");
        if (jwt.RefreshDays is < 1 or > 90) problems.Add("Jwt:RefreshDays must be between 1 and 90.");
        if (problems.Count > 0) throw new InvalidOperationException("Invalid JWT configuration: " + string.Join(" ", problems));
    }

    static readonly string[] WeakDbPasswords = ["", "safqa_dev", "postgres", "password", "123456", "admin", "changeme", "change-me"];

    /// Rejects empty / well-known database passwords outside Development (never logs the connection string).
    public static void ValidateConnectionString(string? cs, bool isDevelopment)
    {
        RequireValue(cs, "ConnectionStrings:Default");
        if (isDevelopment) return;
        var pwd = new Npgsql.NpgsqlConnectionStringBuilder(cs).Password ?? "";
        if (WeakDbPasswords.Contains(pwd, StringComparer.OrdinalIgnoreCase) || pwd.StartsWith("change-me", StringComparison.OrdinalIgnoreCase) || pwd.Length < 12)
            throw new InvalidOperationException("The database password in ConnectionStrings:Default is empty, a known default, or shorter than 12 characters.");
    }

    public static void RequireValue(string? value, string name)
    {
        if (string.IsNullOrWhiteSpace(value)) throw new InvalidOperationException($"{name} is not configured.");
    }

    /// Normalises and validates a list of CORS/allow-listed origins. Rejects wildcards, paths and (outside development) non-HTTPS origins.
    public static string[] ValidateOrigins(IEnumerable<string>? origins, string name, bool isDevelopment)
    {
        var result = new List<string>();
        foreach (var raw in origins ?? [])
        {
            var o = raw?.Trim() ?? "";
            if (o.Length == 0) continue;
            if (o.Contains('*') || !Uri.TryCreate(o, UriKind.Absolute, out var u) || (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps)
                || !string.IsNullOrEmpty(u.UserInfo) || u.PathAndQuery != "/" || !string.IsNullOrEmpty(u.Fragment))
                throw new InvalidOperationException($"{name} contains an invalid origin '{o}'. Use scheme://host[:port] only, no wildcards or paths.");
            var local = u.IsLoopback;
            if (!isDevelopment && u.Scheme != Uri.UriSchemeHttps && !local)
                throw new InvalidOperationException($"{name} origin '{o}' must use HTTPS outside development.");
            var normalized = u.GetLeftPart(UriPartial.Authority);
            if (!result.Contains(normalized, StringComparer.OrdinalIgnoreCase)) result.Add(normalized);
        }
        return [.. result];
    }

    public static void ValidateEmail(EmailOptions e, bool isDevelopment)
    {
        var p = (e.Provider ?? "none").Trim().ToLowerInvariant();
        switch (p)
        {
            case "none": return;
            case "file":
                if (!isDevelopment) throw new InvalidOperationException("Email:Provider=file is only allowed in Development.");
                return;
            case "smtp":
                if (string.IsNullOrWhiteSpace(e.Host) || string.IsNullOrWhiteSpace(e.From))
                    throw new InvalidOperationException("Email:Provider=smtp requires Email:Host and Email:From.");
                return;
            default: throw new InvalidOperationException($"Unknown Email:Provider '{e.Provider}' (use none, smtp or file).");
        }
    }
}
