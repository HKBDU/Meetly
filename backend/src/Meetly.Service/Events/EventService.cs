using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Meetly.Repository.Entity;
using Meetly.Repository.Enum;
using Meetly.Repository.EventScheduling;
using Meetly.Service.Calendar;
using Meetly.Service.Common;
using Meetly.Service.Email;
using Meetly.Service.JwtService;
using Meetly.Service.Realtime;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Meetly.Service.EventScheduling;

public sealed class EventService(
    IEventRepository repository,
    IJwtService jwt,
    IEventRealtimeNotifier notifier,
    IEmailQueue emailQueue,
    IOptions<AppOptions> appOptions,
    ILogger<EventService> logger) : IEventService
{
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    public const string DefaultTimeZone = "Asia/Ho_Chi_Minh";
    private static readonly PasswordHasher<EventParticipants> PasswordHasher = new();

    public async Task<CreateEventResponse> CreateAsync(CreateEventRequest request, CancellationToken cancellationToken)
    {
        var title = Text(request.Title, "title", InputLimits.TitleMaxLength);
        var adminName = Text(request.Admin.Username, "admin.username", InputLimits.UsernameMaxLength);
        // Admin bắt buộc có mật khẩu: nếu không, ai biết tên admin cũng lấy được token admin qua /participants/access
        var adminPassword = Password(request.Admin.Password, "admin.password", required: true)!;
        var granularity = request.Granularity?.ToLowerInvariant() switch
        {
            "hours" => EventGranularity.Hours,
            "days" when request.EventType == (int)EventType.Dates => EventGranularity.Days,
            "days" => throw new EventException(422, "Day-based events require specific dates."),
            _ => throw new EventException(422, "granularity must be hours or days.")
        };
        var code = await NewCode(cancellationToken);
        var entity = new Events
        {
            Id = Guid.NewGuid(),
            Title = title,
            EventType = (EventType)request.EventType,
            Granularity = granularity,
            ShortCode = code,
            URL = appOptions.Value.EventUrl(code),
            TimeZone = NormalizeTimeZone(request.TimeZone),
            AvailableDates = ParseCreateDates(request),
            CreatedAt = DateTimeOffset.UtcNow
        };
        SetDailyHours(entity, request.DailyStartTime, request.DailyEndTime);
        var admin = new EventParticipants
        {
            Id = Guid.NewGuid(),
            EventId = entity.Id,
            Username = adminName,
            IsAdmin = true,
            PasswordHash = PasswordHasher.HashPassword(null!, adminPassword),
            CreatedAt = DateTimeOffset.UtcNow
        };
        repository.Add(entity);
        repository.Add(admin);
        await repository.SaveChangesAsync(cancellationToken);
        var access = IssueToken(entity, admin);
        return new CreateEventResponse
        {
            ShortCode = code,
            Url = appOptions.Value.EventUrl(code),
            ParticipantId = admin.Id,
            IsAdmin = true,
            AccessToken = access.Token,
            ExpiresAt = access.ExpiresAt,
            Status = (int)entity.Status,
            Revision = entity.Revision
        };
    }

    public async Task<EventResponse> GetAsync(string shortCode, CancellationToken cancellationToken) =>
        ToResponse(await repository.GetReadOnlyAsync(NormalizeCode(shortCode), cancellationToken)
            ?? throw new EventException(404, "Event not found."));

    public async Task<ParticipantAccessResponse> AccessAsync(string shortCode, ParticipantAccessRequest request, CancellationToken cancellationToken)
    {
        var name = Text(request.Username, "username", InputLimits.UsernameMaxLength);
        var password = Password(request.Password, "password", required: false);
        var entity = await GetEventAsync(shortCode, cancellationToken);
        var participant = entity.Participants.SingleOrDefault(x => string.Equals(x.Username, name, StringComparison.OrdinalIgnoreCase));
        var isNew = participant is null;
        if (participant is null)
        {
            participant = new EventParticipants
            {
                Id = Guid.NewGuid(),
                EventId = entity.Id,
                Username = name,
                PasswordHash = password is null ? null : PasswordHasher.HashPassword(null!, password),
                IsAdmin = false,
                CreatedAt = DateTimeOffset.UtcNow
            };
            // Người mới làm đổi danh sách participant (tổng số trên heatmap) nên tăng revision và báo realtime
            await using (var transaction = await repository.BeginTransactionAsync(cancellationToken))
            {
                entity.Revision = await repository.TryBumpRevisionAsync(entity.Id, requireOpen: false, cancellationToken)
                    ?? throw new EventException(404, "Event not found.");
                repository.Add(participant);
                await repository.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            await notifier.NotifyAvailabilityChangedAsync(
                entity.ShortCode, new AvailabilityChange(participant.Username, entity.Revision, [], entity.Granularity), cancellationToken);
        }
        else Verify(participant, password);

        var access = IssueToken(entity, participant);
        return new ParticipantAccessResponse
        {
            ParticipantId = participant.Id,
            Username = participant.Username,
            IsAdmin = participant.IsAdmin,
            IsNewParticipant = isNew,
            AccessToken = access.Token,
            ExpiresAt = access.ExpiresAt,
            EventStatus = (int)entity.Status,
            Revision = entity.Revision,
            TimeSlots = participant.TimeSlots.Select(ToParticipantSlot).ToList(),
            AvailableDays = participant.DayVotes.Select(x => x.Date).Order().ToList()
        };
    }

    public async Task<ParticipantMeResponse> GetCurrentParticipantAsync(string shortCode, ClaimsPrincipal user, CancellationToken cancellationToken)
    {
        var entity = await GetEventAsync(shortCode, cancellationToken);
        var id = user.FindFirstValue("participantId");
        if (!Guid.TryParse(id, out var participantId) || user.FindFirstValue("eventId") != entity.Id.ToString())
            throw new EventException(403, "Token does not belong to this event.");
        var participant = entity.Participants.SingleOrDefault(x => x.Id == participantId)
            ?? throw new EventException(404, "Participant not found.");
        return new ParticipantMeResponse
        {
            ParticipantId = participant.Id,
            Username = participant.Username,
            IsAdmin = participant.IsAdmin,
            TimeSlots = participant.TimeSlots.Select(ToParticipantSlot).ToList(),
            AvailableDays = participant.DayVotes.Select(x => x.Date).Order().ToList(),
            EventStatus = (int)entity.Status,
            Revision = entity.Revision
        };
    }

    public async Task<FinalizeEventResponse> FinalizeAsync(string shortCode, ClaimsPrincipal user, FinalizeEventRequest request, CancellationToken cancellationToken)
    {
        var entity = await GetEventAsync(shortCode, cancellationToken);
        RequireAdmin(entity, user);
        if (entity.Status != EventStatus.Open) throw new EventException(409, "Event is already finalized.");
        // Kiểm tra link trước khi đụng vào entity: link sai thì trả 422 và event vẫn Open
        var meetingUrl = NormalizeMeetingUrl(request.MeetingUrl);
        var slots = BuildFinalSlots(entity, request);
        var previousRevision = entity.Revision;
        var snapshot = entity;

        await using (var transaction = await repository.BeginTransactionAsync(cancellationToken))
        {
            // Chặn race với participant đang lưu lịch: sau dòng này mọi lần lưu mới đều thấy Status != Open
            await BumpRevisionAsync(entity, cancellationToken);
            if (entity.Revision != previousRevision + 1)
            {
                snapshot = await repository.GetReadOnlyAsync(entity.ShortCode, cancellationToken)
                    ?? throw new EventException(404, "Event not found.");
                slots = BuildFinalSlots(snapshot, request);
            }
            repository.AddFinalSlots(entity, slots);
            var first = slots[0];
            if (first.StartTime is not null)
            {
                entity.FinalDate = first.StartDate;
                entity.FinalDayOfWeek = first.DayOfWeek;
                entity.FinalStartTime = first.StartTime;
                entity.FinalEndTime = first.EndTime;
            }
            entity.Status = EventStatus.Finalized;
            // Không gửi link thì giữ link admin đã gắn trước khi chốt (PUT /meeting-url)
            entity.MeetingUrl = meetingUrl ?? snapshot.MeetingUrl;
            await repository.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        shortCode = entity.ShortCode;
        var response = new FinalizeEventResponse((int)entity.Status, ToFinalSchedule(slots[0]), entity.Revision, entity.MeetingUrl)
        {
            FinalSlots = slots.Select(ToFinalSlot).ToList()
        };
        await notifier.NotifyEventFinalizedAsync(shortCode, response, cancellationToken);

        // Gửi nền (có retry): lỗi email không được làm hỏng việc chốt lịch, cũng không bắt admin chờ
        var recipients = await repository.GetEmailsAsync(entity.Id, cancellationToken);
        if (recipients.Count > 0)
        {
            // Use the configuration read under the lock if an edit committed before this finalization.
            snapshot.Status = entity.Status;
            snapshot.FinalSlots = entity.FinalSlots;
            snapshot.MeetingUrl = entity.MeetingUrl;
            var (googleCalendarUrls, attachments) = BuildCalendarExtras(snapshot);
            var message = new EmailMessage(
                recipients,
                FinalizedEmailTemplate.Subject(snapshot.Title),
                FinalizedEmailTemplate.Render(new FinalizedEmailModel(
                    snapshot.Title,
                    response.FinalSlots,
                    snapshot.Participants.Count,
                    appOptions.Value.EventUrl(shortCode),
                    appOptions.Value.FrontendBaseUrl,
                    googleCalendarUrls,
                    attachments.Count > 0,
                    snapshot.MeetingUrl)),
                attachments);
            if (!emailQueue.Enqueue(message))
                logger.LogError("Could not queue finalized event email for {ShortCode}", shortCode);
        }

        return response;
    }

    public async Task<MeetingUrlResponse> UpdateMeetingUrlAsync(string shortCode, ClaimsPrincipal user, UpdateMeetingUrlRequest request, CancellationToken cancellationToken)
    {
        var entity = await GetEventAsync(shortCode, cancellationToken);
        RequireAdmin(entity, user);
        // Gắn được cả khi event còn Open (link họp chuẩn bị trước) lẫn sau khi chốt
        var meetingUrl = NormalizeMeetingUrl(request.MeetingUrl);

        await using (var transaction = await repository.BeginTransactionAsync(cancellationToken))
        {
            entity.Revision = await repository.TryBumpRevisionAsync(entity.Id, requireOpen: false, cancellationToken)
                ?? throw new EventException(404, "Event not found.");
            entity.UpdatedAt = DateTimeOffset.UtcNow;
            entity.MeetingUrl = meetingUrl;
            await repository.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        // Không gửi lại email khi chỉ đổi link (tránh spam); cả nhóm thấy link mới qua realtime
        var response = new MeetingUrlResponse(entity.MeetingUrl, entity.Revision);
        await notifier.NotifyMeetingUrlUpdatedAsync(entity.ShortCode, response, cancellationToken);
        return response;
    }

    public async Task<CalendarFileResponse> GetCalendarAsync(string shortCode, CancellationToken cancellationToken)
    {
        var entity = await repository.GetReadOnlyAsync(NormalizeCode(shortCode), cancellationToken)
            ?? throw new EventException(404, "Event not found.");
        var now = DateTimeOffset.UtcNow;
        var invites = CalendarInviteBuilder.FromEvent(entity, appOptions.Value.EventUrl(entity.ShortCode), now);
        if (invites.Count == 0) throw new EventException(409, "Event is not finalized yet.");
        return new CalendarFileResponse($"meetly-{entity.ShortCode}.ics", CalendarInviteBuilder.ToIcs(invites, now));
    }

    /// <summary>
    /// Link Google Calendar và file invite.ics cho email đã chốt. Lỗi ở đây chỉ làm email thiếu phần lịch,
    /// không được chặn việc gửi email.
    /// </summary>
    private (IReadOnlyList<string> GoogleCalendarUrls, IReadOnlyList<EmailAttachment> Attachments) BuildCalendarExtras(Events entity)
    {
        try
        {
            var now = DateTimeOffset.UtcNow;
            var invites = CalendarInviteBuilder.FromEvent(entity, appOptions.Value.EventUrl(entity.ShortCode), now);
            if (invites.Count == 0) return ([], []);
            return (
                invites.Select(CalendarInviteBuilder.GoogleCalendarUrl).ToList(),
                [new EmailAttachment("invite.ics", Encoding.UTF8.GetBytes(CalendarInviteBuilder.ToIcs(invites, now)))]);
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Could not build calendar invite for {ShortCode}", entity.ShortCode);
            return ([], []);
        }
    }

    public async Task UpdateAsync(string shortCode, ClaimsPrincipal user, UpdateEventRequest request, CancellationToken cancellationToken)
    {
        var entity = await GetEventAsync(shortCode, cancellationToken);
        RequireAdmin(entity, user);
        if (entity.Status != EventStatus.Open) throw new EventException(409, "Event is finalized.");

        entity.Title = Text(request.Title, "title", InputLimits.TitleMaxLength);
        entity.EventType = (EventType)request.EventType;
        if (entity.Granularity == EventGranularity.Days && entity.EventType != EventType.Dates)
            throw new EventException(422, "Day-based events require specific dates.");
        SetDailyHours(entity, request.DailyStartTime, request.DailyEndTime);
        var dates = ParseUpdateDates(request);

        await using var transaction = await repository.BeginTransactionAsync(cancellationToken);
        await BumpRevisionAsync(entity, cancellationToken);
        await repository.ReplaceAvailableDatesAsync(entity, dates, cancellationToken);
        await repository.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        await notifier.NotifyEventUpdatedAsync(entity.ShortCode, entity.Revision, cancellationToken);
    }

    private async Task<Events> GetEventAsync(string shortCode, CancellationToken cancellationToken) =>
        await repository.GetAsync(NormalizeCode(shortCode), cancellationToken) ?? throw new EventException(404, "Event not found.");

    /// <summary>ShortCode luôn lưu chữ hoa; chấp nhận người dùng gõ chữ thường.</summary>
    private static string NormalizeCode(string shortCode) => shortCode.Trim().ToUpperInvariant();

    /// <summary>
    /// Phải gọi trong transaction và trước SaveChanges: câu UPDATE khoá dòng event nên
    /// các lần ghi đồng thời xếp hàng, mỗi lần có revision riêng. Event đã chốt thì trả 409.
    /// </summary>
    private async Task BumpRevisionAsync(Events entity, CancellationToken cancellationToken)
    {
        var revision = await repository.TryBumpRevisionAsync(entity.Id, requireOpen: true, cancellationToken)
            ?? throw new EventException(409, "Event is no longer open.");
        // Gán lại cho entity đang tracking để SaveChanges ghi đúng giá trị vừa tăng, không ghi đè bằng số cũ
        entity.Revision = revision;
        entity.UpdatedAt = DateTimeOffset.UtcNow;
    }

    private async Task<string> NewCode(CancellationToken cancellationToken)
    {
        string code;
        do code = RandomNumberGenerator.GetString(Alphabet, 6);
        while (await repository.ShortCodeExistsAsync(code, cancellationToken));
        return code;
    }

    private (string Token, DateTimeOffset ExpiresAt) IssueToken(Events entity, EventParticipants participant)
    {
        var token = jwt.GenerateAccessToken(
        [
            new Claim(ClaimTypes.NameIdentifier, participant.Id.ToString()), new Claim("participantId", participant.Id.ToString()),
            new Claim("eventId", entity.Id.ToString()), new Claim("shortCode", entity.ShortCode),
            new Claim("isAdmin", participant.IsAdmin.ToString().ToLowerInvariant()),
            new Claim(ClaimTypes.Role, participant.IsAdmin ? "Admin" : "User")
        ]);
        var expiresAt = new DateTimeOffset(new JwtSecurityTokenHandler().ReadJwtToken(token).ValidTo, TimeSpan.Zero);
        return (token, expiresAt);
    }

    private static List<EventAvailableDates> ParseCreateDates(CreateEventRequest request)
    {
        if (request.AvailableDates.Count > InputLimits.MaxAvailableDates || request.AvailableWeekdays.Count > 7)
            throw new EventException(422, $"An event can have at most {InputLimits.MaxAvailableDates} dates.");
        if (request.EventType == (int)EventType.Dates && request.AvailableDates.Count > 0 && request.AvailableWeekdays.Count == 0)
            return request.AvailableDates.Distinct().Select(date => new EventAvailableDates { Id = Guid.NewGuid(), SpecificDate = date, CreatedAt = DateTimeOffset.UtcNow }).ToList();
        if (request.EventType == (int)EventType.Weekdays && request.AvailableDates.Count == 0 && request.AvailableWeekdays.Count > 0 && request.AvailableWeekdays.All(day => (int)day is >= 0 and <= 6))
            return request.AvailableWeekdays.Distinct().Select(day => new EventAvailableDates { Id = Guid.NewGuid(), DayOfWeek = (Meetly.Repository.Enum.DayOfWeek)(int)day, CreatedAt = DateTimeOffset.UtcNow }).ToList();
        throw new EventException(422, "Event dates and weekdays are invalid.");
    }

    private static List<EventAvailableDates> ParseUpdateDates(UpdateEventRequest request)
    {
        return ParseCreateDates(new CreateEventRequest
        {
            EventType = request.EventType,
            AvailableDates = request.AvailableDates,
            AvailableWeekdays = request.AvailableWeekdays
        });
    }

    private EventResponse ToResponse(Events entity) => new()
    {
        Title = entity.Title,
        ShortCode = entity.ShortCode,
        Url = appOptions.Value.EventUrl(entity.ShortCode),
        EventType = (int)entity.EventType,
        Granularity = entity.Granularity == EventGranularity.Days ? "days" : "hours",
        TimeZone = entity.TimeZone,
        AvailableDates = entity.AvailableDates.Where(x => x.SpecificDate.HasValue).Select(x => x.SpecificDate!.Value).ToList(),
        AvailableWeekdays = entity.AvailableDates.Where(x => x.DayOfWeek.HasValue).Select(x => (System.DayOfWeek)(int)x.DayOfWeek!.Value).ToList(),
        DailyStartTime = Format(entity.DailyStartTime),
        DailyEndTime = Format(entity.DailyEndTime),
        Status = (int)entity.Status,
        Revision = entity.Revision,
        Participants = entity.Participants.Select(x => new EventParticipantResponse(x.Username)).ToList(),
        HeatmapGrid = HeatmapBuilder.Build(entity),
        DayHeatmap = HeatmapBuilder.BuildDays(entity),
        FinalSlots = entity.GetFinalSlots().Select(ToFinalSlot).ToList(),
        FinalSchedule = ToFinalSchedule(entity.GetFinalSlots().FirstOrDefault()),
        MeetingUrl = entity.MeetingUrl
    };

    private static FinalScheduleResponse? ToFinalSchedule(FinalSlots? slot) =>
        slot is { StartTime: { } start, EndTime: { } end }
            ? new(slot.StartDate?.ToString("yyyy-MM-dd"), (int?)slot.DayOfWeek, Format(start), Format(end))
            : null;

    private static FinalSlotResponse ToFinalSlot(FinalSlots slot) => new(
        slot.Id, slot.Order, slot.IsBackup ? "backup" : "main", slot.StartDate, slot.EndDate,
        (int?)slot.DayOfWeek, slot.StartTime?.ToString("HH:mm"), slot.EndTime?.ToString("HH:mm"));

    private static ParticipantTimeSlotResponse ToParticipantSlot(TimeSlots slot) => new(slot.SpecificDate, slot.DayOfWeek is null ? null : (System.DayOfWeek)(int)slot.DayOfWeek.Value, Format(slot.StartTime), Format(slot.EndTime));
    private static void RequireAdmin(Events entity, ClaimsPrincipal user)
    {
        var value = user.FindFirstValue("participantId");
        if (!Guid.TryParse(value, out var id) || !entity.Participants.Any(x => x.Id == id && x.IsAdmin)) throw new EventException(403, "Admin access is required.");
    }
    private static List<FinalSlots> BuildFinalSlots(Events entity, FinalizeEventRequest request)
    {
        var allDay = entity.Granularity == EventGranularity.Days;
        var mode = request.Mode ?? "series";
        if (mode is not ("series" or "backup") || (allDay && mode == "backup"))
            throw new EventException(422, "Invalid finalization mode for this event.");
        var hasLegacyFields = request.SpecificDate is not null || request.DayOfWeek is not null ||
            request.StartTime is not null || request.EndTime is not null;
        if (request.Slots is not null && hasLegacyFields)
            throw new EventException(422, "Send slots or the legacy schedule fields, not both.");
        var inputs = request.Slots ??
            [new(request.SpecificDate, request.SpecificDate, request.DayOfWeek, request.StartTime, request.EndTime)];
        if (inputs.Count is < 1 or > InputLimits.MaxFinalSlots)
            throw new EventException(422, $"Finalization requires 1-{InputLimits.MaxFinalSlots} slots.");

        var slots = new List<FinalSlots>(inputs.Count);
        foreach (var input in inputs)
        {
            if (input is null) throw new EventException(422, "A slot cannot be null.");
            ValidateFinalSlot(entity, input, allDay);
            var weekday = (Meetly.Repository.Enum.DayOfWeek?)input.DayOfWeek;
            var overlaps = slots.Any(slot => allDay
                ? slot.StartDate <= input.EndDate && input.StartDate <= slot.EndDate
                : slot.StartDate == input.StartDate && slot.DayOfWeek == weekday &&
                  slot.StartTime < input.EndTime && input.StartTime < slot.EndTime);
            if (overlaps) throw new EventException(422, "Final slots cannot overlap.");
            slots.Add(new FinalSlots
            {
                Id = Guid.NewGuid(),
                EventId = entity.Id,
                Order = slots.Count + 1,
                IsBackup = mode == "backup" && slots.Count > 0,
                StartDate = input.StartDate,
                EndDate = input.EndDate,
                DayOfWeek = weekday,
                StartTime = input.StartTime,
                EndTime = input.EndTime
            });
        }
        return slots;
    }

    private static void ValidateFinalSlot(Events entity, FinalSlotRequest slot, bool allDay)
    {
        if (allDay)
        {
            if (slot.StartTime is not null || slot.EndTime is not null)
                throw new EventException(422, "Day-based slots cannot contain times.");
        }
        else
        {
            if (slot.StartTime is not { } start || slot.EndTime is not { } end || start >= end)
                throw new EventException(422, "startTime must be before endTime.");
            if (!InputLimits.IsOnSlotBoundary(start) || !InputLimits.IsOnSlotBoundary(end))
                throw new EventException(422, $"Final time must be on {InputLimits.SlotMinutes}-minute steps.");
            if (start < entity.DailyStartTime || end > entity.DailyEndTime)
                throw new EventException(422, "Final time is outside the event hours.");
        }

        if (entity.EventType == EventType.Dates)
        {
            if (slot.DayOfWeek is not null || slot.StartDate is not { } first || slot.EndDate is not { } last ||
                first > last || (allDay ? last == DateOnly.MaxValue : first != last))
                throw new EventException(422, "Invalid date range for this event.");
            if (entity.AvailableDates.Count(x => x.SpecificDate >= first && x.SpecificDate <= last) != last.DayNumber - first.DayNumber + 1)
                throw new EventException(422, "All selected dates must belong to the event.");
            return;
        }

        if (allDay || slot.StartDate is not null || slot.EndDate is not null || slot.DayOfWeek is not (>= 0 and <= 6) ||
            !entity.AvailableDates.Any(x => (int?)x.DayOfWeek == slot.DayOfWeek))
            throw new EventException(422, "Select a weekday that belongs to the event.");
    }
    private static string Format(TimeOnly time) => time.ToString("HH:mm");

    /// <summary>
    /// Link cuộc họp do admin dán (Meet, Zoom, Teams...). Bỏ trống thì null. Chỉ nhận URL https tuyệt đối
    /// để FE gắn vào thẻ &lt;a&gt; an toàn (chặn javascript:, data:...); không giới hạn host.
    /// </summary>
    public static string? NormalizeMeetingUrl(string? value)
    {
        var url = value?.Trim();
        if (string.IsNullOrEmpty(url)) return null;
        if (url.Length > InputLimits.MeetingUrlMaxLength)
            throw new EventException(422, $"meetingUrl must be at most {InputLimits.MeetingUrlMaxLength} characters.");
        // Chặn cả link có "user@" trước host (https://evil.example@meet.google.com/...), kiểu link hay dùng để giả dạng
        if (url.Any(char.IsWhiteSpace) ||
            !Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            uri.Scheme != Uri.UriSchemeHttps ||
            string.IsNullOrEmpty(uri.Host) ||
            !string.IsNullOrEmpty(uri.UserInfo))
            throw new EventException(422, "meetingUrl must be a valid https URL.");
        return url;
    }

    /// <summary>
    /// Múi giờ của event theo tên IANA (dùng cho lịch .ics và Google Calendar). Client cũ không gửi,
    /// hoặc server không nhận ra tên, thì dùng giờ Việt Nam để không chặn việc tạo event.
    /// </summary>
    public static string NormalizeTimeZone(string? value)
    {
        var id = value?.Trim();
        if (string.IsNullOrEmpty(id) || id.Length > InputLimits.TimeZoneMaxLength || !TimeZoneInfo.TryFindSystemTimeZoneById(id, out _))
            return DefaultTimeZone;
        // Tên kiểu Windows ("SE Asia Standard Time") thì đổi sang IANA vì lịch và trình duyệt chỉ hiểu IANA
        if (TimeZoneInfo.TryConvertWindowsIdToIanaId(id, out var iana)) return iana;
        return id;
    }
    private static string Text(string? value, string name, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value)) throw new EventException(422, $"{name} is required.");
        var trimmed = value.Trim();
        return trimmed.Length <= maxLength ? trimmed : throw new EventException(422, $"{name} must be at most {maxLength} characters.");
    }

    /// <summary>Trả null khi không nhập (và không bắt buộc); không trim để giữ nguyên mật khẩu người dùng gõ.</summary>
    private static string? Password(string? value, string name, bool required)
    {
        if (string.IsNullOrEmpty(value))
            return required ? throw new EventException(422, $"{name} is required.") : null;
        if (value.Length < InputLimits.PasswordMinLength || value.Length > InputLimits.PasswordMaxLength)
            throw new EventException(422, $"{name} must be {InputLimits.PasswordMinLength}-{InputLimits.PasswordMaxLength} characters.");
        return value;
    }
    private static void SetDailyHours(Events entity, TimeOnly start, TimeOnly end)
    {
        if (entity.Granularity == EventGranularity.Days)
        {
            // Keep the legacy daily-hour columns valid. Day voting ignores them.
            start = TimeOnly.MinValue;
            end = start.AddMinutes(InputLimits.SlotMinutes);
        }
        if (start >= end) throw new EventException(422, "dailyStartTime must be before dailyEndTime.");
        if (!InputLimits.IsOnSlotBoundary(start) || !InputLimits.IsOnSlotBoundary(end))
            throw new EventException(422, $"Daily times must be on {InputLimits.SlotMinutes}-minute steps.");
        entity.DailyStartTime = start;
        entity.DailyEndTime = end;
    }
    private static void Verify(EventParticipants participant, string? password)
    {
        if (participant.PasswordHash is null)
        {
            // Event cũ có admin không mật khẩu: chặn để không ai mạo danh admin chỉ bằng username
            if (participant.IsAdmin) throw new EventException(403, "This admin account has no password and can no longer be accessed.");
            return;
        }
        if (string.IsNullOrEmpty(password) ||
            PasswordHasher.VerifyHashedPassword(participant, participant.PasswordHash, password) == PasswordVerificationResult.Failed)
            throw new EventException(401, "Password is invalid.");
    }
}

public sealed class EventException(int statusCode, string message) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
}
