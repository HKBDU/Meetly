using System.Collections.Concurrent;
using Meetly.API.Hubs;
using Meetly.Repository.Enum;
using Meetly.Repository.EventScheduling;
using Meetly.Service.EventScheduling;
using Meetly.Service.Realtime;
using Microsoft.AspNetCore.SignalR;

namespace Meetly.API.Realtime;

/// <summary>
/// Gộp các lần lưu lịch rảnh của cùng event trong một cửa sổ ngắn.
/// Event theo giờ gửi lịch mới của từng người qua `AvailabilityChanged`.
/// Event theo ngày đọc lại dữ liệu đã lưu một lần để gửi `HeatmapUpdated`.
/// </summary>
public sealed class HeatmapBroadcaster(
    IServiceScopeFactory scopeFactory,
    IHubContext<EventHub> hub,
    IHostApplicationLifetime lifetime,
    ILogger<HeatmapBroadcaster> logger)
{
    public static readonly TimeSpan Window = TimeSpan.FromMilliseconds(300);

    private sealed class Batch
    {
        public readonly Dictionary<string, AvailabilityChange> Changes = new(StringComparer.Ordinal);
        public bool Scheduled;
        public bool Closed;
    }

    private readonly ConcurrentDictionary<string, Batch> _pending = new(StringComparer.Ordinal);

    /// <summary>Gọi sau khi đã commit thay đổi. Trả về ngay, broadcast chạy nền.</summary>
    public void Schedule(string shortCode, AvailabilityChange change)
    {
        var code = shortCode.ToUpperInvariant();
        while (true)
        {
            var batch = _pending.GetOrAdd(code, _ => new Batch());
            lock (batch)
            {
                // Lượt này vừa gửi xong: thử lại để vào lượt mới
                if (batch.Closed) continue;
                if (!batch.Changes.TryGetValue(change.Username, out var existing) || existing.Revision < change.Revision)
                    batch.Changes[change.Username] = change;
                if (batch.Scheduled) return;
                batch.Scheduled = true;
            }
            _ = FlushLaterAsync(code, batch);
            return;
        }
    }

    private async Task FlushLaterAsync(string shortCode, Batch batch)
    {
        var stopping = lifetime.ApplicationStopping;
        try
        {
            await Task.Delay(Window, stopping);
            // Gỡ khỏi danh sách TRƯỚC khi đóng: lần lưu đến sau sẽ mở lượt mới, lần lưu đã cầm batch này
            // mà vào lock trước khi đóng thì vẫn nằm trong bản tin dưới đây
            _pending.TryRemove(new KeyValuePair<string, Batch>(shortCode, batch));
            AvailabilityChange[] changes;
            lock (batch)
            {
                batch.Closed = true;
                changes = batch.Changes.Values.OrderBy(x => x.Revision).ToArray();
            }

            if (changes[0].Granularity == EventGranularity.Days)
            {
                await using var scope = scopeFactory.CreateAsyncScope();
                var entity = await scope.ServiceProvider.GetRequiredService<IEventRepository>()
                    .GetReadOnlyAsync(shortCode, stopping);
                if (entity is null) return;

                await hub.Clients.Group(EventHub.GroupName(shortCode)).SendAsync(
                    "HeatmapUpdated",
                    new
                    {
                        shortCode = entity.ShortCode,
                        revision = entity.Revision,
                        participants = entity.Participants.Select(x => new EventParticipantResponse(x.Username)).ToList(),
                        heatmapGrid = HeatmapBuilder.Build(entity),
                        dayHeatmap = HeatmapBuilder.BuildDays(entity)
                    },
                    stopping);
                return;
            }

            await hub.Clients.Group(EventHub.GroupName(shortCode)).SendAsync(
                "AvailabilityChanged",
                new
                {
                    shortCode,
                    revision = changes.Max(x => x.Revision),
                    changes = changes.Select(x => new { username = x.Username, revision = x.Revision, timeSlots = x.TimeSlots })
                },
                stopping);
        }
        catch (OperationCanceledException) when (stopping.IsCancellationRequested)
        {
        }
        catch (Exception exception)
        {
            _pending.TryRemove(new KeyValuePair<string, Batch>(shortCode, batch));
            logger.LogError(exception, "Broadcasting availability for {ShortCode} failed", shortCode);
        }
    }
}
