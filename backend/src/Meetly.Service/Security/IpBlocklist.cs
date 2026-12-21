using System.Net;
using Meetly.Repository.Entity;

namespace Meetly.Service.Security;

public enum IpVerdict
{
    None,
    Allowed,
    Blocked
}

/// <summary>
/// Danh sách chặn / cho qua trong bộ nhớ để middleware kiểm tra mỗi request mà không chạm DB.
/// Nạp lại từ DB định kỳ và ngay sau khi admin sửa. "Cho qua" luôn thắng "chặn".
/// </summary>
public sealed class IpBlocklist(TimeProvider clock)
{
    private sealed record Entry(Guid Id, IPNetwork Network, IpRuleKind Kind, DateTimeOffset? ExpiresAt);

    private volatile Entry[] _entries = [];

    public int Count => _entries.Length;

    public void Replace(IEnumerable<IpRules> rules) =>
        _entries = rules
            .Select(rule => TryParseNetwork(rule.Value, out var network) ? new Entry(rule.Id, network, rule.Kind, rule.ExpiresAt) : null)
            .OfType<Entry>()
            .ToArray();

    public void Add(IpRules rule)
    {
        if (!TryParseNetwork(rule.Value, out var network)) return;
        _entries = [.. _entries, new Entry(rule.Id, network, rule.Kind, rule.ExpiresAt)];
    }

    public IpVerdict Check(IPAddress? address)
    {
        if (address is null) return IpVerdict.None;
        address = Normalize(address);
        var now = clock.GetUtcNow();
        var verdict = IpVerdict.None;
        foreach (var entry in _entries)
        {
            if (entry.ExpiresAt is { } expires && expires <= now) continue;
            if (entry.Network.BaseAddress.AddressFamily != address.AddressFamily || !entry.Network.Contains(address)) continue;
            if (entry.Kind == IpRuleKind.Allow) return IpVerdict.Allowed;
            verdict = IpVerdict.Blocked;
        }
        return verdict;
    }

    public IpVerdict Check(string ip) => IPAddress.TryParse(ip, out var address) ? Check(address) : IpVerdict.None;

    private static readonly IPNetwork[] NonPublic =
    [
        IPNetwork.Parse("0.0.0.0/8"), IPNetwork.Parse("10.0.0.0/8"), IPNetwork.Parse("100.64.0.0/10"), IPNetwork.Parse("127.0.0.0/8"),
        IPNetwork.Parse("169.254.0.0/16"), IPNetwork.Parse("172.16.0.0/12"), IPNetwork.Parse("192.168.0.0/16"),
        IPNetwork.Parse("::/127"), IPNetwork.Parse("fc00::/7"), IPNetwork.Parse("fe80::/10"),
    ];

    /// <summary>
    /// IP nội bộ hoặc của proxy (10.x, 192.168.x, loopback...). Thấy loại này nghĩa là chưa lấy được IP thật của client;
    /// chặn nó là chặn mọi người dùng đứng sau proxy, nên không bao giờ tự chặn.
    /// </summary>
    public static bool IsPublic(IPAddress address)
    {
        address = Normalize(address);
        return !NonPublic.Any(network => network.BaseAddress.AddressFamily == address.AddressFamily && network.Contains(address));
    }

    public static bool IsPublic(string ip) => IPAddress.TryParse(ip, out var address) && IsPublic(address);

    /// <summary>IPv4 đi qua socket IPv6 có dạng ::ffff:1.2.3.4; đổi về IPv4 để so với luật.</summary>
    public static IPAddress Normalize(IPAddress address) => address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address;

    /// <summary>Nhận một IP ("1.2.3.4") hoặc dải CIDR ("10.0.0.0/24", "2001:db8::/32"); dải phải khớp ranh giới mạng.</summary>
    public static bool TryParseNetwork(string? value, out IPNetwork network)
    {
        network = default;
        if (string.IsNullOrWhiteSpace(value)) return false;
        var text = value.Trim();
        if (text.Contains('/')) return IPNetwork.TryParse(text, out network);
        if (!IPAddress.TryParse(text, out var address)) return false;
        address = Normalize(address);
        network = new IPNetwork(address, address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork ? 32 : 128);
        return true;
    }

    /// <summary>Dạng chuẩn để lưu: IP đơn không kèm "/32", IPv4 không ở dạng ánh xạ IPv6.</summary>
    public static string? Canonical(string? value)
    {
        if (!TryParseNetwork(value, out var network)) return null;
        var single = network.PrefixLength == (network.BaseAddress.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork ? 32 : 128);
        return single ? network.BaseAddress.ToString() : network.ToString();
    }
}
