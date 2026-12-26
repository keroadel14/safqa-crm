using System.Security.Claims;
using System.Text;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using FluentValidation;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Safqa.API;
using Safqa.Application;
using Safqa.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
var cfg = builder.Configuration; var env = builder.Environment;
QuestPDF.Settings.License = QuestPDF.Infrastructure.LicenseType.Community;

// ---------- Fail-fast configuration (no silent fallbacks to development secrets) ----------
var jwt = cfg.GetSection("Jwt").Get<JwtOptions>() ?? new JwtOptions();
StartupValidation.ValidateJwt(jwt, env.IsDevelopment());
StartupValidation.ValidateConnectionString(cfg.GetConnectionString("Default"), env.IsDevelopment());
var corsOrigins = StartupValidation.ValidateOrigins(cfg.GetSection("Cors:Origins").Get<string[]>(), "Cors:Origins", env.IsDevelopment());
var captureOrigins = StartupValidation.ValidateOrigins(cfg.GetSection("PublicCapture:AllowedOrigins").Get<string[]>(), "PublicCapture:AllowedOrigins", env.IsDevelopment());
StartupValidation.ValidateEmail(cfg.GetSection("Email").Get<EmailOptions>() ?? new EmailOptions(), env.IsDevelopment());

builder.Services.AddDbContext<SafqaDbContext>(o => o.UseNpgsql(cfg.GetConnectionString("Default")));
builder.Services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<SafqaDbContext>());
builder.Services.AddIdentityCore<IdentityUser<Guid>>(o =>
{
    o.Password.RequiredLength = 8;
    o.User.RequireUniqueEmail = true;
    o.Lockout.MaxFailedAccessAttempts = 5;
    o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(10);
}).AddRoles<IdentityRole<Guid>>().AddEntityFrameworkStores<SafqaDbContext>().AddDefaultTokenProviders();
builder.Services.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = TimeSpan.FromMinutes(30));

var dataProtection = builder.Services.AddDataProtection().SetApplicationName("safqa-crm");
var keysPath = cfg["DataProtection:KeysPath"];
if (!string.IsNullOrWhiteSpace(keysPath)) dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keysPath));

builder.Services.Configure<JwtOptions>(cfg.GetSection("Jwt"));
builder.Services.Configure<AppOptions>(cfg.GetSection("App"));
builder.Services.Configure<EmailOptions>(cfg.GetSection("Email"));
switch ((cfg["Email:Provider"] ?? "none").ToLowerInvariant())
{
    case "smtp": builder.Services.AddScoped<IEmailService, SmtpEmailService>(); break;
    case "file": builder.Services.AddScoped<IEmailService, FileEmailService>(); break;
    default: builder.Services.AddScoped<IEmailService, NullEmailService>(); break;
}

var authBuilder = builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme);
authBuilder.AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidIssuer = jwt.Issuer,
        ValidateAudience = true,
        ValidAudience = jwt.Audience,
        ValidateLifetime = true,
        RequireExpirationTime = true,
        RequireSignedTokens = true,
        ValidateIssuerSigningKey = true,
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
        ClockSkew = TimeSpan.FromSeconds(30),
        RoleClaimType = "role",
        NameClaimType = "sub"
    };
    o.Events = new JwtBearerEvents
    {
        OnMessageReceived = ctx =>
        {
            var t = ctx.Request.Query["access_token"];
            if (!string.IsNullOrEmpty(t) && ctx.HttpContext.Request.Path.StartsWithSegments("/hubs")) ctx.Token = t;
            return Task.CompletedTask;
        },
        // Server-side re-check on every request: deactivated users, password resets (security stamp), role or tenant changes
        // invalidate outstanding access tokens immediately instead of after they expire.
        OnTokenValidated = async ctx =>
        {
            var p = ctx.Principal;
            if (!Guid.TryParse(p?.FindFirstValue("sub"), out var uid)) { ctx.Fail("invalid subject"); return; }
            var db = ctx.HttpContext.RequestServices.GetRequiredService<SafqaDbContext>();
            var row = await db.Users.Where(u => u.Id == uid)
                .Join(db.Profiles, u => u.Id, pr => pr.Id, (u, pr) => new { u.SecurityStamp, pr.IsActive, pr.Role, pr.OrganizationId })
                .FirstOrDefaultAsync(ctx.HttpContext.RequestAborted);
            if (row is null || !row.IsActive
                || TokenService.StampHash(row.SecurityStamp) != p!.FindFirstValue("sst")
                || row.Role.ToString() != p.FindFirstValue("role")
                || row.OrganizationId.ToString() != p.FindFirstValue("org"))
                ctx.Fail("token no longer valid");
        }
    };
});

// ---- external sign-in (Google / GitHub): enabled only when Auth:<Provider>:ClientId/ClientSecret are configured ----
ExternalProviders.Validate(cfg);
authBuilder.AddCookie(ExternalProviders.CookieScheme, o =>
{
    o.Cookie.Name = "orvex.external";
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Lax;
    o.Cookie.SecurePolicy = env.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    o.ExpireTimeSpan = TimeSpan.FromMinutes(10);
});
if (ExternalProviders.IsConfigured(cfg, "Google"))
    authBuilder.AddGoogle("Google", o =>
    {
        o.ClientId = cfg["Auth:Google:ClientId"]!; o.ClientSecret = cfg["Auth:Google:ClientSecret"]!;
        o.SignInScheme = ExternalProviders.CookieScheme;
        o.CallbackPath = "/api/v1/auth/external/signin-google";
        o.ClaimActions.MapJsonKey("email_verified", "verified_email");
    });
if (ExternalProviders.IsConfigured(cfg, "GitHub"))
    authBuilder.AddGitHub("GitHub", o =>
    {
        o.ClientId = cfg["Auth:GitHub:ClientId"]!; o.ClientSecret = cfg["Auth:GitHub:ClientSecret"]!;
        o.SignInScheme = ExternalProviders.CookieScheme;
        o.CallbackPath = "/api/v1/auth/external/signin-github";
        o.Scope.Add("user:email");
        o.Events.OnCreatingTicket = ExternalProviders.GitHubVerifiedEmail;
    });
builder.Services.AddSingleton<ExternalLoginCodes>();
builder.Services.AddAuthorization(o =>
{
    o.AddPolicy(Policies.AdminOnly, p => p.RequireRole("Admin"));
    o.AddPolicy(Policies.ManagerOrAdmin, p => p.RequireRole("Admin", "Manager"));
});

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, CurrentUser>();
builder.Services.AddScoped<TokenService>();
builder.Services.AddScoped<LeadRoutingService>();
builder.Services.AddScoped<QuotePdfService>();
builder.Services.AddSingleton<IUserIdProvider, SubUserIdProvider>();

builder.Services.AddMediatR(c => c.RegisterServicesFromAssemblyContaining<ConvertLeadCommand>());
builder.Services.AddTransient(typeof(IPipelineBehavior<,>), typeof(ValidationBehavior<,>));
builder.Services.AddValidatorsFromAssemblyContaining<ConvertLeadCommand>();
builder.Services.AddValidatorsFromAssemblyContaining<LoginValidator>();

builder.Services.AddControllers(o => o.Filters.Add<ValidationFilter>())
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddSignalR();
// X-Forwarded-* is honoured ONLY from explicitly trusted proxies (ForwardedHeaders:KnownProxies / KnownNetworks as CIDR).
// Anything else could let a client spoof its IP and bypass rate limiting. TrustAllProxies=true is an explicit, documented opt-in
// for platforms whose proxy IPs are not fixed (the API port must then be unreachable except through that proxy).
var fwd = cfg.GetSection("ForwardedHeaders");
var fwdProxies = fwd.GetSection("KnownProxies").Get<string[]>() ?? [];
var fwdNetworks = fwd.GetSection("KnownNetworks").Get<string[]>() ?? [];
var fwdTrustAll = fwd.GetValue<bool>("TrustAllProxies");
var useForwarded = env.IsDevelopment() || fwdTrustAll || fwdProxies.Length > 0 || fwdNetworks.Length > 0;
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.ForwardLimit = 1;
    if (env.IsDevelopment() && !fwdTrustAll && fwdProxies.Length == 0 && fwdNetworks.Length == 0) return;   // keep framework default (loopback only)
    o.KnownNetworks.Clear(); o.KnownProxies.Clear();
    if (fwdTrustAll) return;                                         // empty lists = trust the immediate proxy
    foreach (var p in fwdProxies) o.KnownProxies.Add(System.Net.IPAddress.Parse(p));
    foreach (var n in fwdNetworks)
    {
        var parts = n.Split('/');
        o.KnownNetworks.Add(new Microsoft.AspNetCore.HttpOverrides.IPNetwork(System.Net.IPAddress.Parse(parts[0]), int.Parse(parts[1])));
    }
});

builder.Services.AddCors(o =>
{
    // Explicit origins only. With none configured every cross-origin browser request is refused (same-origin proxy still works).
    o.AddDefaultPolicy(p =>
    {
        if (corsOrigins.Length > 0) p.WithOrigins(corsOrigins).AllowAnyHeader().AllowAnyMethod().AllowCredentials();
    });
    o.AddPolicy("public-capture", p =>
    {
        if (captureOrigins.Length > 0) p.WithOrigins(captureOrigins).WithHeaders("Content-Type").WithMethods("POST");
    });
});

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = 429;
    static RateLimitPartition<string> PerIp(HttpContext c, int permits) => RateLimitPartition.GetFixedWindowLimiter(
        c.Connection.RemoteIpAddress?.ToString() ?? "anon", _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1) });
    o.AddPolicy("public-capture", c => PerIp(c, 10));
    o.AddPolicy("auth", c => PerIp(c, 20));
    o.AddPolicy("forgot-password", c => PerIp(c, 5));
    o.AddPolicy("reset-password", c => PerIp(c, 10));
});

builder.Services.AddSingleton<DbInitState>();
builder.Services.AddHostedService<DatabaseInitializer>();
builder.Services.AddHealthChecks().AddCheck<DatabaseReadinessCheck>("database", tags: ["ready"]);

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "ORVEX CRM API", Version = "v1" });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Paste the access token"
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" } },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

if (useForwarded) app.UseForwardedHeaders();
else app.Logger.LogWarning("ForwardedHeaders not configured: X-Forwarded-* is ignored, so rate limiting sees the proxy IP. Set ForwardedHeaders__KnownNetworks__0 (CIDR) or ForwardedHeaders__KnownProxies__0.");
app.Use(async (ctx, next) =>
{
    var h = ctx.Response.Headers;
    h["X-Content-Type-Options"] = "nosniff";
    h["X-Frame-Options"] = "DENY";
    h["Referrer-Policy"] = "no-referrer";
    h["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()";
    if (!env.IsDevelopment()) h["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
    await next();
});
if (!env.IsDevelopment()) app.UseHsts();     // TLS is terminated by the platform proxy; HSTS is only honoured over HTTPS
app.UseMiddleware<ExceptionMiddleware>();
if (env.IsDevelopment() || cfg.GetValue<bool>("Swagger:Enabled"))
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapHub<NotificationsHub>("/hubs/notifications");

if (string.IsNullOrWhiteSpace(keysPath) && !env.IsDevelopment())
    app.Logger.LogWarning("DataProtection:KeysPath is not set: password-reset links stop working after every restart/redeploy. Mount a persistent volume and set it.");

app.MapGet("/", () => Results.Ok(new { name = "ORVEX CRM API", status = "running" }));
static Task WriteStatus(HttpContext c, HealthReport r)
{
    c.Response.ContentType = "application/json";
    return c.Response.WriteAsync(r.Status == HealthStatus.Healthy ? "{\"status\":\"ok\"}" : "{\"status\":\"unavailable\"}");
}
var live = new Microsoft.AspNetCore.Diagnostics.HealthChecks.HealthCheckOptions { Predicate = _ => false, ResponseWriter = WriteStatus };
app.MapHealthChecks("/health/live", live);
app.MapHealthChecks("/health", live);                      // kept for existing platform health checks (liveness only)
app.MapHealthChecks("/health/ready", new Microsoft.AspNetCore.Diagnostics.HealthChecks.HealthCheckOptions { Predicate = c => c.Tags.Contains("ready"), ResponseWriter = WriteStatus });

app.Run();

/// Makes the entry point visible to WebApplicationFactory in the integration tests.
public partial class Program { }
