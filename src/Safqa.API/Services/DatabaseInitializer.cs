using Microsoft.Extensions.Diagnostics.HealthChecks;
using Safqa.Infrastructure;
namespace Safqa.API;

public enum DbInitStatus { Pending, Ready, Failed }

public class DbInitState
{
    int _s;
    public DbInitStatus Status { get => (DbInitStatus)Volatile.Read(ref _s); set => Volatile.Write(ref _s, (int)value); }
}

/// Runs migrations / seeding in the background so the HTTP port opens immediately (cloud health checks),
/// but NEVER swallows failures: on error it logs critically and stops the host with a non-zero exit code.
public class DatabaseInitializer(IServiceScopeFactory sf, IConfiguration cfg, IHostEnvironment env, DbInitState state,
    IHostApplicationLifetime life, ILogger<DatabaseInitializer> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        await Task.Yield();
        try
        {
            var demo = cfg.GetValue<bool>("Seed:Demo");
            if (demo && !env.IsDevelopment())
                throw new InvalidOperationException("Seed:Demo=true is only allowed when ASPNETCORE_ENVIRONMENT=Development. Demo accounts use public passwords.");
            var allowEnsure = env.IsDevelopment() || cfg.GetValue<bool>("Database:AllowEnsureCreated");
            var adminPassword = cfg["SEED_ADMIN_PASSWORD"] ?? cfg["Seed:AdminPassword"];
            var adminEmail = cfg["SEED_ADMIN_EMAIL"] ?? cfg["Seed:AdminEmail"];
            using var scope = sf.CreateScope();
            await DbInitializer.SeedAsync(scope.ServiceProvider, demo, adminPassword, adminEmail, allowEnsure, ct);
            state.Status = DbInitStatus.Ready;
            log.LogInformation("Database initialised (demo seed: {Demo}).", demo);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
        catch (Exception ex)
        {
            state.Status = DbInitStatus.Failed;
            log.LogCritical(ex, "Database initialisation failed - stopping the application.");
            Environment.ExitCode = 1;
            life.StopApplication();
        }
    }
}

/// Readiness: fails until initialisation finished and the database answers. Exposes no details publicly.
public class DatabaseReadinessCheck(IServiceScopeFactory sf, DbInitState state) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default)
    {
        if (state.Status != DbInitStatus.Ready) return HealthCheckResult.Unhealthy("database not initialised");
        try
        {
            using var scope = sf.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<SafqaDbContext>();
            return await db.Database.CanConnectAsync(ct) ? HealthCheckResult.Healthy() : HealthCheckResult.Unhealthy("database unreachable");
        }
        catch (Exception) { return HealthCheckResult.Unhealthy("database unreachable"); }
    }
}
