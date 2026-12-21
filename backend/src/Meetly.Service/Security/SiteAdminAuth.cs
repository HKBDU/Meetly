using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace Meetly.Service.Security;

/// <summary>
/// Cấu hình đăng nhập trang quản trị, chỉ đặt bằng biến môi trường:
/// `SiteAdmin__PasswordHash` (tạo bằng `dotnet Meetly.API.dll hash-admin-password`) và `SiteAdmin__JwtSecret` (>= 32 byte).
/// Thiếu một trong hai thì trang admin bị tắt.
/// </summary>
public sealed class SiteAdminOptions
{
    public const string SectionName = "SiteAdmin";
    public const string Scheme = "SiteAdmin";
    public const string Role = "SiteAdmin";
    public const string Issuer = "meetly-site-admin";
    public const string Audience = "meetly-site-admin";

    public string? PasswordHash { get; set; }
    public string? JwtSecret { get; set; }
    public int TokenHours { get; set; } = 8;

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(PasswordHash) && JwtSecret is not null && Encoding.UTF8.GetByteCount(JwtSecret) >= 32;

    /// <summary>Khoá ký token admin; chưa cấu hình thì dùng khoá ngẫu nhiên để không token nào hợp lệ.</summary>
    public SymmetricSecurityKey SigningKey() =>
        new(IsConfigured ? Encoding.UTF8.GetBytes(JwtSecret!) : RandomNumberGenerator.GetBytes(64));
}

public sealed record SiteAdminLoginResponse(string AccessToken, DateTimeOffset ExpiresAt);

public interface ISiteAdminAuth
{
    SiteAdminLoginResponse Login(string? password);
}

public sealed class SiteAdminAuth(IOptions<SiteAdminOptions> options, TimeProvider clock) : ISiteAdminAuth
{
    private static readonly PasswordHasher<object> Hasher = new();
    private readonly SymmetricSecurityKey _key = options.Value.SigningKey();

    public static string HashPassword(string password) => Hasher.HashPassword(new object(), password);

    public SiteAdminLoginResponse Login(string? password)
    {
        var settings = options.Value;
        if (!settings.IsConfigured) throw new AdminException(503, "Admin sign-in is not configured.");
        if (string.IsNullOrEmpty(password) || password.Length > 200) throw new AdminException(401, "Wrong password.");

        PasswordVerificationResult result;
        try
        {
            result = Hasher.VerifyHashedPassword(new object(), settings.PasswordHash!, password);
        }
        catch (FormatException)
        {
            throw new AdminException(503, "Admin sign-in is not configured.");
        }
        if (result == PasswordVerificationResult.Failed) throw new AdminException(401, "Wrong password.");

        var now = clock.GetUtcNow();
        var expires = now.AddHours(Math.Clamp(settings.TokenHours, 1, 24));
        var token = new JwtSecurityToken(
            issuer: SiteAdminOptions.Issuer,
            audience: SiteAdminOptions.Audience,
            claims:
            [
                new Claim(JwtRegisteredClaimNames.Sub, "site-admin"),
                new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
                new Claim(ClaimTypes.Role, SiteAdminOptions.Role),
            ],
            notBefore: now.UtcDateTime,
            expires: expires.UtcDateTime,
            signingCredentials: new SigningCredentials(_key, SecurityAlgorithms.HmacSha256));
        return new SiteAdminLoginResponse(new JwtSecurityTokenHandler().WriteToken(token), expires);
    }
}
