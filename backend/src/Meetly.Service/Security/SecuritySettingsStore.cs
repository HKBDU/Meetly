using System.Text.Json;
using Meetly.Repository.Security;

namespace Meetly.Service.Security;

/// <summary>Cài đặt bảo mật đang dùng, giữ trong bộ nhớ; DB là nơi lưu bền.</summary>
public sealed class SecuritySettingsStore
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private volatile SecuritySettings _current = new();

    public SecuritySettings Current => _current;

    public async Task LoadAsync(ISecurityRepository repository, CancellationToken cancellationToken)
    {
        var json = await repository.GetSettingsJsonAsync(cancellationToken);
        if (string.IsNullOrWhiteSpace(json)) return;
        try
        {
            _current = (JsonSerializer.Deserialize<SecuritySettings>(json, JsonOptions) ?? new SecuritySettings()).Normalize();
        }
        catch (JsonException)
        {
            // Dòng lưu hỏng: giữ cài đặt mặc định thay vì làm hỏng việc phát hiện
        }
    }

    public async Task<SecuritySettings> SaveAsync(ISecurityRepository repository, SecuritySettings settings, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var normalized = settings.Normalize();
        await repository.SaveSettingsJsonAsync(JsonSerializer.Serialize(normalized, JsonOptions), now, cancellationToken);
        _current = normalized;
        return normalized;
    }
}
