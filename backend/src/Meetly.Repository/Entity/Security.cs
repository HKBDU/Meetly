namespace Meetly.Repository.Entity;

/// <summary>Số request của một route trong một phút, theo nhóm mã trả về (2, 3, 4, 5).</summary>
public class RequestStatsMinute
{
    public DateTimeOffset Minute { get; set; }
    public string Route { get; set; } = null!;
    public short StatusClass { get; set; }
    public int Count { get; set; }
    public long TotalMs { get; set; }
    public int MaxMs { get; set; }
}

/// <summary>Hoạt động của một IP trong một phút; chỉ đếm, không lưu nội dung request.</summary>
public class IpActivityMinute
{
    public DateTimeOffset Minute { get; set; }
    public string Ip { get; set; } = null!;
    public int Requests { get; set; }
    public int ClientErrors { get; set; }
    public int Unauthorized { get; set; }
    public int NotFound { get; set; }
    public int RateLimited { get; set; }
    public int Blocked { get; set; }
    public int DistinctCodes { get; set; }
}

public enum IpRuleKind : short
{
    Block = 1,
    Allow = 2
}

public enum IpRuleSource : short
{
    Manual = 1,
    Auto = 2
}

/// <summary>Một IP hoặc dải CIDR bị chặn hay được cho qua; `ExpiresAt` null là vô thời hạn.</summary>
public class IpRules
{
    public Guid Id { get; set; }
    public string Value { get; set; } = null!;
    public IpRuleKind Kind { get; set; }
    public IpRuleSource Source { get; set; }
    public string Reason { get; set; } = null!;
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ExpiresAt { get; set; }
}

public enum IncidentSeverity : short
{
    Info = 1,
    Warning = 2,
    Critical = 3
}

/// <summary>Một lần luật phát hiện bất thường được kích hoạt.</summary>
public class SecurityIncidents
{
    public Guid Id { get; set; }
    /// <summary>Null với sự cố toàn hệ thống (VD lỗi 5xx tăng vọt).</summary>
    public string? Ip { get; set; }
    public string Rule { get; set; } = null!;
    public IncidentSeverity Severity { get; set; }
    public string Detail { get; set; } = null!;
    /// <summary>Số phút đã chặn IP vì sự cố này; null nếu chỉ cảnh báo.</summary>
    public int? BlockedMinutes { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? AcknowledgedAt { get; set; }
}

/// <summary>Cài đặt bảo mật sửa được trên trang admin, lưu dạng JSON trong một dòng duy nhất.</summary>
public class SecuritySettingsRow
{
    public int Id { get; set; }
    public string Json { get; set; } = null!;
    public DateTimeOffset UpdatedAt { get; set; }
}
