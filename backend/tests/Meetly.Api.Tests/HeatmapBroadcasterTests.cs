using System.Collections.Concurrent;
using Meetly.API.Hubs;
using Meetly.API.Realtime;
using Meetly.Service.EventScheduling;
using Meetly.Service.Realtime;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;

namespace Meetly.Api.Tests;

public class HeatmapBroadcasterTests
{
    private sealed class RecordingHub : IHubContext<EventHub>, IHubClients, IClientProxy
    {
        public ConcurrentQueue<(string Method, object?[] Args)> Sent { get; } = new();
        IHubClients IHubContext<EventHub>.Clients => this;
        IGroupManager IHubContext<EventHub>.Groups => throw new NotSupportedException();
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
        {
            Sent.Enqueue((method, args));
            return Task.CompletedTask;
        }
        IClientProxy IHubClients<IClientProxy>.All => this;
        IClientProxy IHubClients<IClientProxy>.AllExcept(IReadOnlyList<string> excludedConnectionIds) => this;
        IClientProxy IHubClients<IClientProxy>.Client(string connectionId) => this;
        IClientProxy IHubClients<IClientProxy>.Clients(IReadOnlyList<string> connectionIds) => this;
        IClientProxy IHubClients<IClientProxy>.Group(string groupName) => this;
        IClientProxy IHubClients<IClientProxy>.GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => this;
        IClientProxy IHubClients<IClientProxy>.Groups(IReadOnlyList<string> groupNames) => this;
        IClientProxy IHubClients<IClientProxy>.User(string userId) => this;
        IClientProxy IHubClients<IClientProxy>.Users(IReadOnlyList<string> userIds) => this;
    }

    private sealed class Lifetime : IHostApplicationLifetime
    {
        public CancellationToken ApplicationStarted => CancellationToken.None;
        public CancellationToken ApplicationStopping => CancellationToken.None;
        public CancellationToken ApplicationStopped => CancellationToken.None;
        public void StopApplication() { }
    }

    private static AvailabilityChange Change(string username, long revision, params string[] startTimes) =>
        new(username, revision, startTimes.Select(x => new ParticipantTimeSlotResponse(null, DayOfWeek.Monday, x, "10:00")).ToList());

    private static T Prop<T>(object target, string name) => (T)target.GetType().GetProperty(name)!.GetValue(target)!;

    private static (RecordingHub Hub, HeatmapBroadcaster Broadcaster) Create()
    {
        var hub = new RecordingHub();
        return (hub, new HeatmapBroadcaster(hub, new Lifetime(), NullLogger<HeatmapBroadcaster>.Instance));
    }

    [Fact]
    public async Task Schedule_CoalescesBurstIntoOneMessageWithOnlyTheChangedPeople()
    {
        var (hub, broadcaster) = Create();

        broadcaster.Schedule("abc234", Change("An", 2, "09:00"));
        broadcaster.Schedule("ABC234", Change("Binh", 3, "09:15"));
        broadcaster.Schedule("ABC234", Change("An", 4, "09:30"));
        await Task.Delay(HeatmapBroadcaster.Window * 3);

        var sent = Assert.Single(hub.Sent);
        Assert.Equal("AvailabilityChanged", sent.Method);
        var payload = sent.Args[0]!;
        Assert.Equal("ABC234", Prop<string>(payload, "shortCode"));
        Assert.Equal(4L, Prop<long>(payload, "revision"));
        var changes = Prop<IEnumerable<object>>(payload, "changes").ToList();
        // Mỗi người một mục, giữ bản mới nhất, xếp theo revision
        Assert.Equal(["Binh", "An"], changes.Select(x => Prop<string>(x, "username")));
        Assert.Equal([3L, 4L], changes.Select(x => Prop<long>(x, "revision")));
        var anSlots = Prop<IReadOnlyList<ParticipantTimeSlotResponse>>(changes[1], "timeSlots");
        Assert.Equal("09:30", Assert.Single(anSlots).StartTime);
    }

    [Fact]
    public async Task Schedule_LateOlderChangeDoesNotReplaceNewerOne()
    {
        var (hub, broadcaster) = Create();

        broadcaster.Schedule("ABC234", Change("An", 5, "09:30"));
        broadcaster.Schedule("ABC234", Change("An", 4, "09:00"));
        await Task.Delay(HeatmapBroadcaster.Window * 3);

        var change = Assert.Single(Prop<IEnumerable<object>>(Assert.Single(hub.Sent).Args[0]!, "changes"));
        Assert.Equal(5L, Prop<long>(change, "revision"));
    }

    [Fact]
    public async Task Schedule_AfterFlushStartsANewMessage()
    {
        var (hub, broadcaster) = Create();

        broadcaster.Schedule("ABC234", Change("An", 2));
        await Task.Delay(HeatmapBroadcaster.Window * 3);
        broadcaster.Schedule("ABC234", Change("Binh", 3));
        await Task.Delay(HeatmapBroadcaster.Window * 3);

        Assert.Equal(2, hub.Sent.Count);
    }
}
