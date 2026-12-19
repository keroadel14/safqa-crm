using FluentAssertions;
using Safqa.API;
namespace Safqa.UnitTests;

public class StartupValidationTests
{
    static JwtOptions Jwt(string key) => new() { Key = key };

    [Theory]
    [InlineData("")]
    [InlineData("too-short")]
    public void Missing_or_short_key_is_rejected_everywhere(string key)
    {
        FluentActions.Invoking(() => StartupValidation.ValidateJwt(Jwt(key), isDevelopment: true)).Should().Throw<InvalidOperationException>();
        FluentActions.Invoking(() => StartupValidation.ValidateJwt(Jwt(key), isDevelopment: false)).Should().Throw<InvalidOperationException>();
    }

    [Theory]
    [InlineData("SafqaSecretKeyExample-not-a-real-key-0123456789")]
    [InlineData("dev-only-signing-key-change-me-0123456789abcdef")]
    public void Known_placeholder_keys_are_rejected_outside_development(string key)
    {
        FluentActions.Invoking(() => StartupValidation.ValidateJwt(Jwt(key), isDevelopment: false)).Should().Throw<InvalidOperationException>();
        FluentActions.Invoking(() => StartupValidation.ValidateJwt(Jwt(key), isDevelopment: true)).Should().NotThrow();
    }

    [Fact]
    public void Random_long_key_is_accepted_in_production() =>
        FluentActions.Invoking(() => StartupValidation.ValidateJwt(Jwt("unit-test-signing-key-0123456789-abcdefghij"), false)).Should().NotThrow();

    [Theory]
    [InlineData("*")]
    [InlineData("https://*.example.com")]
    [InlineData("https://app.example.com/path")]
    [InlineData("not a url")]
    public void Wildcard_or_malformed_origins_are_rejected(string origin) =>
        FluentActions.Invoking(() => StartupValidation.ValidateOrigins([origin], "Cors:Origins", false)).Should().Throw<InvalidOperationException>();

    [Fact]
    public void Http_origin_only_allowed_for_loopback_or_development()
    {
        FluentActions.Invoking(() => StartupValidation.ValidateOrigins(["http://app.example.com"], "x", false)).Should().Throw<InvalidOperationException>();
        FluentActions.Invoking(() => StartupValidation.ValidateOrigins(["http://localhost:3000"], "x", false)).Should().NotThrow();
        FluentActions.Invoking(() => StartupValidation.ValidateOrigins(["http://app.example.com"], "x", true)).Should().NotThrow();
        StartupValidation.ValidateOrigins(["https://App.example.com/", "https://app.example.com"], "x", false).Should().HaveCount(1);
    }

    [Theory]
    [InlineData("Host=h;Database=d;Username=u;Password=safqa_dev")]
    [InlineData("Host=h;Database=d;Username=u;Password=short")]
    [InlineData("Host=h;Database=d;Username=u")]
    public void Weak_database_passwords_are_rejected_outside_development(string cs)
    {
        FluentActions.Invoking(() => StartupValidation.ValidateConnectionString(cs, false)).Should().Throw<InvalidOperationException>();
        FluentActions.Invoking(() => StartupValidation.ValidateConnectionString(cs, true)).Should().NotThrow();
    }

    [Fact]
    public void Strong_database_password_is_accepted() =>
        FluentActions.Invoking(() => StartupValidation.ValidateConnectionString("Host=h;Database=d;Username=u;Password=unit-test-db-password-1", false)).Should().NotThrow();

    [Fact]
    public void File_email_provider_is_development_only()
    {
        FluentActions.Invoking(() => StartupValidation.ValidateEmail(new EmailOptions { Provider = "file" }, false)).Should().Throw<InvalidOperationException>();
        FluentActions.Invoking(() => StartupValidation.ValidateEmail(new EmailOptions { Provider = "file" }, true)).Should().NotThrow();
        FluentActions.Invoking(() => StartupValidation.ValidateEmail(new EmailOptions { Provider = "smtp" }, false)).Should().Throw<InvalidOperationException>();
    }
}
