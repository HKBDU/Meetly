using Meetly.Repository.Entity;
using Meetly.Repository.Enum;
using Meetly.Service.EventScheduling;

namespace Meetly.Api.Tests;

public class FinalizationTests
{
    private static readonly DateOnly First = new(2026, 12, 15);
    private static readonly DateOnly Last = First.AddDays(2);
    private const string Code = "ABC234";

    [Theory]
    [InlineData("series", EventType.Dates, 2)]
    [InlineData("backup", EventType.Dates, 1)]
    [InlineData("series", EventType.Weekdays, 2)]
    public async Task Finalize_PreservesOrderAndExportsOnlyScheduledSlots(string mode, EventType type, int expectedInvites)
    {
        var (repo, entity, admin) = Seed();
        var slots = new List<FinalSlotRequest?> { Timed(First, 9), Timed(Last, 13) };
        if (type == EventType.Weekdays)
        {
            entity.EventType = type;
            entity.AvailableDates =
            [
                new EventAvailableDates { DayOfWeek = Repository.Enum.DayOfWeek.Monday },
                new EventAvailableDates { DayOfWeek = Repository.Enum.DayOfWeek.Thursday }
            ];
            slots = [new(null, null, 1, new(9, 0), new(10, 0)), new(null, null, 4, new(13, 0), new(14, 0))];
        }
        var queue = new FakeEmailQueue();
        repo.Emails.Add("guest@example.com");
        var service = TestServices.EventService(repo, queue);

        var response = await service.FinalizeAsync(Code, TestServices.User(admin.Id, Code), new() { Mode = mode, Slots = slots }, default);
        var detail = await service.GetAsync(Code, default);
        var calendar = await service.GetCalendarAsync(Code, default);

        Assert.Equal(new[] { 1, 2 }, response.FinalSlots.Select(x => x.Order));
        Assert.Equal(mode == "backup" ? "backup" : "main", response.FinalSlots[1].Role);
        Assert.Equal("09:00", detail.FinalSchedule?.StartTime);
        Assert.Equal(response.FinalSlots, detail.FinalSlots);
        Assert.Equal(expectedInvites, calendar.Content.Split("BEGIN:VEVENT").Length - 1);
        Assert.Equal(expectedInvites == 2, calendar.Content.Contains("UID:ABC234-2@meetly"));
        Assert.Contains(mode == "backup" ? "Giờ dự phòng" : "Buổi 2", Assert.Single(queue.Messages).Html);
        if (type == EventType.Weekdays)
        {
            Assert.Null(detail.FinalSlots[0].StartDate);
            Assert.Contains("RRULE:FREQ=WEEKLY;BYDAY=MO", calendar.Content);
            Assert.Contains("RRULE:FREQ=WEEKLY;BYDAY=TH", calendar.Content);
        }
    }

    [Theory]
    [InlineData("overlap")]
    [InlineData("over-limit")]
    [InlineData("outside-dates")]
    [InlineData("outside-hours")]
    [InlineData("off-grid")]
    [InlineData("empty")]
    [InlineData("null-slot")]
    public async Task Finalize_RejectsInvalidSlotsBeforeChangingTheEvent(string invalid)
    {
        var (repo, entity, admin) = Seed();
        var valid = Timed(First, 9);
        List<FinalSlotRequest?> slots = invalid switch
        {
            "overlap" => [valid, valid with { EndTime = new(11, 0) }],
            "over-limit" => Enumerable.Repeat<FinalSlotRequest?>(valid, 11).ToList(),
            "outside-dates" => [Timed(First.AddDays(-1), 9)],
            "outside-hours" => [Timed(First, 8)],
            "off-grid" => [valid with { StartTime = new TimeOnly(9, 0).Add(TimeSpan.FromTicks(1)) }],
            "empty" => [],
            _ => [null]
        };

        var error = await Assert.ThrowsAsync<EventException>(() => TestServices.EventService(repo).FinalizeAsync(
            Code, TestServices.User(admin.Id, Code), new() { Slots = slots }, default));

        Assert.Equal(422, error.StatusCode);
        Assert.Equal(EventStatus.Open, entity.Status);
        Assert.Equal(0, entity.Revision);
        Assert.Empty(entity.FinalSlots);
    }

    [Fact]
    public async Task Finalize_RequiresContiguousDaysAndExportsExclusiveEndDate()
    {
        var (repo, entity, admin) = Seed();
        entity.Granularity = EventGranularity.Days;
        var middle = entity.AvailableDates.Single(x => x.SpecificDate == First.AddDays(1));
        entity.AvailableDates.Remove(middle);
        admin.DayVotes.Add(new() { ParticipantId = admin.Id, EventId = entity.Id, Date = First });
        var service = TestServices.EventService(repo);
        var request = new FinalizeEventRequest { Mode = "series", Slots = [new(First, Last, null, null, null)] };
        var user = TestServices.User(admin.Id, Code);

        var error = await Assert.ThrowsAsync<EventException>(() => service.FinalizeAsync(Code, user, request, default));
        Assert.Equal(422, error.StatusCode);
        entity.AvailableDates.Add(middle);

        var response = await service.FinalizeAsync(Code, user, request, default);
        var detail = await service.GetAsync(Code, default);
        var calendar = await service.GetCalendarAsync(Code, default);

        Assert.Null(response.FinalSchedule);
        Assert.Null(Assert.Single(response.FinalSlots).StartTime);
        Assert.Equal("days", detail.Granularity);
        Assert.Empty(detail.HeatmapGrid);
        Assert.Equal(new[] { 1, 0, 0 }, detail.DayHeatmap.Select(x => x.Count));
        Assert.Contains("DTSTART;VALUE=DATE:20261215\r\n", calendar.Content);
        Assert.Contains("DTEND;VALUE=DATE:20261218\r\n", calendar.Content);
    }

    private static FinalSlotRequest Timed(DateOnly date, int hour) =>
        new(date, date, null, new TimeOnly(hour, 0), new TimeOnly(hour + 1, 0));

    private static (FakeEventRepository, Events, EventParticipants) Seed()
    {
        var entity = new Events
        {
            Id = Guid.NewGuid(),
            Title = "Schedule",
            ShortCode = Code,
            TimeZone = "Asia/Ho_Chi_Minh",
            EventType = EventType.Dates,
            DailyStartTime = new TimeOnly(9, 0),
            DailyEndTime = new TimeOnly(17, 0),
            AvailableDates = Enumerable.Range(0, 3).Select(day => new EventAvailableDates { SpecificDate = First.AddDays(day) }).ToList()
        };
        var admin = new EventParticipants { Id = Guid.NewGuid(), EventId = entity.Id, Username = "Host", IsAdmin = true };
        entity.Participants.Add(admin);
        var repo = new FakeEventRepository();
        repo.Add(entity);
        return (repo, entity, admin);
    }
}
