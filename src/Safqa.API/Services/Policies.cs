namespace Safqa.API;

/// Named authorization policies (registered in Program.cs). Use these instead of scattering role strings.
public static class Policies
{
    public const string AdminOnly = "AdminOnly";
    public const string ManagerOrAdmin = "ManagerOrAdmin";
}
