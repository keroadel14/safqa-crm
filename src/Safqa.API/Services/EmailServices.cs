using System.Net;
using System.Net.Mail;
using Microsoft.Extensions.Options;
using Safqa.Application;
namespace Safqa.API;

/// Used when no e-mail provider is configured. Never logs message bodies (they contain reset links).
public class NullEmailService(ILogger<NullEmailService> log) : IEmailService
{
    public Task SendAsync(string to, string subject, string textBody, CancellationToken ct = default)
    {
        log.LogWarning("E-mail not sent: no provider configured (Email:Provider=none). Subject: {Subject}", subject);
        return Task.CompletedTask;
    }
}

/// Development-only "mail server": writes each message to a text file in a local folder (git-ignored).
public class FileEmailService(IOptions<EmailOptions> opt) : IEmailService
{
    public async Task SendAsync(string to, string subject, string textBody, CancellationToken ct = default)
    {
        var dir = Path.GetFullPath(opt.Value.OutboxPath);
        Directory.CreateDirectory(dir);
        var file = Path.Combine(dir, $"{DateTime.UtcNow:yyyyMMdd-HHmmssfff}-{Guid.NewGuid():N}.txt");
        await File.WriteAllTextAsync(file, $"To: {to}\nSubject: {subject}\n\n{textBody}\n", ct);
    }
}

public class SmtpEmailService(IOptions<EmailOptions> opt) : IEmailService
{
    public async Task SendAsync(string to, string subject, string textBody, CancellationToken ct = default)
    {
        var o = opt.Value;
        using var msg = new MailMessage(o.From, to, subject, textBody);
        using var client = new SmtpClient(o.Host, o.Port) { EnableSsl = o.UseSsl };
        if (!string.IsNullOrEmpty(o.User)) client.Credentials = new NetworkCredential(o.User, o.Password);
        await client.SendMailAsync(msg, ct);
    }
}
