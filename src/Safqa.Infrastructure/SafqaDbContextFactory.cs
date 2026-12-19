using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
namespace Safqa.Infrastructure;

/// Used only by `dotnet ef` at design time (migrations add/script). `migrations add` never connects to the database;
/// set SAFQA_DESIGN_CONNECTION when running `dotnet ef database update` against a real server.
public class SafqaDbContextFactory : IDesignTimeDbContextFactory<SafqaDbContext>
{
    public SafqaDbContext CreateDbContext(string[] args)
    {
        var cs = Environment.GetEnvironmentVariable("SAFQA_DESIGN_CONNECTION")
                 ?? "Host=localhost;Database=safqa_design;Username=design;Password=design-only";
        return new SafqaDbContext(new DbContextOptionsBuilder<SafqaDbContext>().UseNpgsql(cs).Options);
    }
}