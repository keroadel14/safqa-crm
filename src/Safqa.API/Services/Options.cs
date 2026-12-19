namespace Safqa.API;

public class AppOptions
{
    /// Public URL of the web app (used to build password-reset links). Never taken from request headers.
    public string FrontendBaseUrl { get; set; } = "";
}

public class EmailOptions
{
    /// none | smtp | file (file = development outbox only)
    public string Provider { get; set; } = "none";
    public string From { get; set; } = "";
    public string Host { get; set; } = "";
    public int Port { get; set; } = 587;
    public string User { get; set; } = "";
    public string Password { get; set; } = "";
    public bool UseSsl { get; set; } = true;
    public string OutboxPath { get; set; } = "dev-outbox";
}
