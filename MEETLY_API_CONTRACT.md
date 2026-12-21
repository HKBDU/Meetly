# API CONTRACT - MEETLY

## 0. Quy ước chung

### Base URL

```text
/api/v1
```

### Event Type

```text
1 = Dates
2 = Weekdays
```

### Event Status

```text
1 = Open
2 = Finalized
3 = Closed
```

### DayOfWeek

Thống nhất theo `System.DayOfWeek` của .NET:

```text
0 = Sunday
1 = Monday
2 = Tuesday
3 = Wednesday
4 = Thursday
5 = Friday
6 = Saturday
```

### Authentication

Các API cần xác thực sử dụng:

```http
Authorization: Bearer {accessToken}
```

`accessToken` là token theo phạm vi Event, chứa tối thiểu:

```json
{
  "participantId": "uuid",
  "eventId": "uuid",
  "shortCode": "A1B2C3",
  "isAdmin": false
}
```

MVP **không sử dụng Refresh Token**.

### Response Format

Response thành công:

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Success",
  "value": {}
}
```

Response thất bại:

```json
{
  "isSuccess": false,
  "code": 400,
  "message": "Nội dung lỗi",
  "value": null
}
```

### Revision

Mỗi Event có `Revision BIGINT`. Revision tăng khi state ảnh hưởng đến Event thay đổi:

```text
Participant cập nhật availability
Admin chỉnh sửa Event
Admin finalize Event
```

Ví dụ:

```text
Revision 10
    ↓ Huy cập nhật lịch
Revision 11
    ↓ Admin sửa event
Revision 12
    ↓ Admin finalize
Revision 13
```

Revision được trả về cho FE và gửi kèm SignalR event.

---

# 1. Tạo sự kiện

## POST `/api/v1/events`

### Mô tả

Tạo Event mới đồng thời tạo `EventParticipant` đầu tiên với `IsAdmin = true`. Admin nhận `accessToken` ngay sau khi tạo Event.

`granularity` mặc định là `"hours"`. Gửi `"days"` cùng `eventType: 1` và `availableDates` để tạo sự kiện theo ngày. Chế độ này bỏ qua `dailyStartTime` và `dailyEndTime`. Chế độ được xác định khi tạo sự kiện.

### Request - EventType = Dates

```json
{
  "title": "Họp nhóm SWD",
  "eventType": 1,
  "availableDates": [
    "2026-09-10",
    "2026-09-11",
    "2026-09-12"
  ],
  "availableWeekdays": [],
  "dailyStartTime": "08:00",
  "dailyEndTime": "17:00",
  "timezone": "Asia/Ho_Chi_Minh",
  "admin": {
    "username": "Huy",
    "password": "1234"
  }
}
```

`timezone` **không bắt buộc**: tên múi giờ IANA của người tạo (FE gửi `Intl.DateTimeFormat().resolvedOptions().timeZone`). Giờ trong event (`dailyStartTime`, lịch rảnh, lịch chốt) là giờ địa phương theo múi này, dùng khi xuất `.ics` và link Google Calendar. Bỏ trống, quá 50 ký tự hoặc server không nhận ra thì dùng `Asia/Ho_Chi_Minh`; tên kiểu Windows (`SE Asia Standard Time`) được đổi sang IANA.

`admin.password` **bắt buộc**, dài 4-100 ký tự (nếu thiếu, ai biết username của admin cũng lấy được token admin). Giới hạn khác: `title` ≤ 255 ký tự, `admin.username` ≤ 50, tối đa 62 ngày, `dailyStartTime`/`dailyEndTime` theo bước 15 phút (`00:00`-`23:45`). Sai giới hạn trả `422`.

### Request - EventType = Weekdays

```json
{
  "title": "Weekly Meeting",
  "eventType": 2,
  "availableDates": [],
  "availableWeekdays": [1, 2, 4],
  "dailyStartTime": "08:00",
  "dailyEndTime": "17:00",
  "admin": {
    "username": "Huy",
    "password": "1234"
  }
}
```

### Response - `201 Created`

```json
{
  "isSuccess": true,
  "code": 201,
  "message": "Tạo sự kiện thành công",
  "value": {
    "shortCode": "A1B2C3",
    "url": "https://meetly.com/A1B2C3",
    "participantId": "8fd2f02a-0cdc-4abc-a222-9bc3771a02fc",
    "isAdmin": true,
    "accessToken": "eyJhbGciOi...",
    "expiresAt": "2026-09-11T08:00:00+00:00",
    "status": 1,
    "revision": 0
  }
}
```

---

# 2. Load Event và Heatmap tổng

## GET `/api/v1/events/{shortCode}`

### Authentication

Không bắt buộc.

### Mô tả

Được gọi khi truy cập trang Event để lấy:

- Thông tin Event
- Các ngày/thứ được cấu hình
- Trạng thái Event
- Danh sách Participant
- Heatmap tổng
- Lịch đã finalize nếu có

API này **không trả lịch chi tiết của từng Participant**.

### Response

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Tải sự kiện thành công",
  "value": {
    "title": "Họp nhóm SWD",
    "shortCode": "A1B2C3",
    "url": "https://meetly.com/A1B2C3",
    "eventType": 1,
    "timezone": "Asia/Ho_Chi_Minh",
    "availableDates": [
      "2026-09-10",
      "2026-09-11",
      "2026-09-12"
    ],
    "availableWeekdays": [],
    "dailyStartTime": "08:00",
    "dailyEndTime": "17:00",
    "status": 1,
    "revision": 12,
    "participants": [
      { "username": "Huy" },
      { "username": "Uyên" },
      { "username": "Bảo" }
    ],
    "heatmapGrid": [
      {
        "specificDate": "2026-09-10",
        "dayOfWeek": null,
        "startTime": "08:00",
        "participants": ["Huy", "Uyên", "Bảo"],
        "count": 3
      },
      {
        "specificDate": "2026-09-10",
        "dayOfWeek": null,
        "startTime": "08:15",
        "participants": ["Uyên", "Bảo"],
        "count": 2
      }
    ],
    "finalSchedule": null
  }
}
```

Nếu Event đã Finalized:

```json
{
  "status": 2,
  "finalSchedule": {
    "specificDate": "2026-09-10",
    "dayOfWeek": null,
    "startTime": "08:00",
    "endTime": "09:00"
  },
  "meetingUrl": "https://meet.google.com/abc-defg-hij"
}
```

Response luôn có `granularity`, `dayHeatmap` và `finalSlots`. Với sự kiện theo ngày, `dayHeatmap` chứa một ô `{ date, participants, count }` cho mỗi ngày và `heatmapGrid` là mảng rỗng. `finalSlots` là mảng rỗng khi sự kiện còn mở. Với lịch theo giờ đã chốt, `finalSchedule` tương ứng khung đầu tiên. Lịch cả ngày trả `finalSchedule: null` để giữ định dạng tương thích cho client cũ.

`meetingUrl` nằm ở cấp event và có thể có cả khi event còn Open (xem mục 8.2). Giá trị là `null` khi admin chưa gắn link họp.

---

# 3. Truy cập / tham gia Event

## POST `/api/v1/events/{shortCode}/participants/access`

### Mô tả

API dùng khi Participant nhập Username và Password (Optional).

Nếu username chưa tồn tại, BE tạo `EventParticipant` mới với `IsAdmin = false` và cấp `accessToken`.

Nếu username đã tồn tại, BE xác thực password nếu có, trả lại lịch cá nhân hiện tại và cấp `accessToken`.

### Request

```json
{
  "username": "Huy",
  "password": "123"
}
```

Hoặc:

```json
{
  "username": "Huy",
  "password": null
}
```

### Response

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Truy cập sự kiện thành công",
  "value": {
    "participantId": "8fd2f02a-0cdc-4abc-a222-9bc3771a02fc",
    "username": "Huy",
    "isAdmin": false,
    "isNewParticipant": false,
    "accessToken": "eyJhbGciOi...",
    "expiresAt": "2026-09-11T08:00:00+00:00",
    "eventStatus": 1,
    "revision": 12,
    "timeSlots": [
      {
        "specificDate": "2026-09-10",
        "dayOfWeek": null,
        "startTime": "08:00",
        "endTime": "10:00"
      },
      {
        "specificDate": "2026-09-11",
        "dayOfWeek": null,
        "startTime": "13:00",
        "endTime": "15:00"
      }
    ]
  }
}
```

Nếu User mới:

```json
{
  "isNewParticipant": true,
  "timeSlots": []
}
```

---

# 4. Load dữ liệu Participant hiện tại

## GET `/api/v1/events/{shortCode}/participants/me`

### Authentication

Required.

### Mô tả

Dùng khi FE đã có `accessToken`. Ví dụ user reload browser thì không cần nhập Username/Password lại.

### Response

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Tải lịch cá nhân thành công",
  "value": {
    "participantId": "8fd2f02a-0cdc-4abc-a222-9bc3771a02fc",
    "username": "Huy",
    "isAdmin": false,
    "timeSlots": [
      {
        "specificDate": "2026-09-10",
        "dayOfWeek": null,
        "startTime": "08:00",
        "endTime": "10:00"
      }
    ],
    "eventStatus": 1,
    "revision": 12
  }
}
```

---

# 5. Lưu / cập nhật lịch cá nhân

## PUT `/api/v1/events/{shortCode}/participants/me/availability`

### Authentication

Required.

### Mô tả

Thay thế toàn bộ lịch rảnh hiện tại của Participant bằng `timeSlots` mới.

Với sự kiện theo ngày, gửi `{ "availableDays": ["2026-12-15", "2026-12-16"] }` để thay toàn bộ ngày rảnh. Gửi `{ "availableDays": [] }` để xoá lựa chọn. Bỏ trường `availableDays` khi chỉ đăng ký email. `GET /participants/me` và `POST /participants/access` trả các ngày đã lưu trong `availableDays`.

FE luôn gửi **Free Time**. BE không cần biết người dùng đang thao tác bằng FREE Mode, BUSY Mode, Manual Input hay Drag Select.

### Request - Dates

```json
{
  "email": "user@example.com",
  "timeSlots": [
    {
      "specificDate": "2026-09-10",
      "dayOfWeek": null,
      "startTime": "08:00",
      "endTime": "10:00"
    },
    {
      "specificDate": "2026-09-11",
      "dayOfWeek": null,
      "startTime": "13:00",
      "endTime": "15:00"
    }
  ]
}
```

### Request - Weekdays

```json
{
  "email": null,
  "timeSlots": [
    {
      "specificDate": null,
      "dayOfWeek": 1,
      "startTime": "08:00",
      "endTime": "10:00"
    },
    {
      "specificDate": null,
      "dayOfWeek": 3,
      "startTime": "14:00",
      "endTime": "16:00"
    }
  ]
}
```

Nếu `email != null`, BE insert vào `EventEmails`. Nếu `(EventId, Email)` đã tồn tại thì không insert duplicate.

### BE Validate

```text
Event.Status == Open
StartTime < EndTime
TimeSlot nằm trong DailyStartTime → DailyEndTime
SpecificDate thuộc EventAvailableDates
hoặc DayOfWeek thuộc EventAvailableDates
```

### Response

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Cập nhật lịch rảnh thành công",
  "value": {
    "revision": 13
  }
}
```

Sau khi transaction thành công:

```text
Revision++
→ SignalR AvailabilityChanged (theo giờ) hoặc HeatmapUpdated (theo ngày)
```

---

# 6. Gợi ý khung giờ phù hợp

## GET `/api/v1/events/{shortCode}/suggestions`

### Authentication

Admin Required.

### Query Params

```text
keyParticipant
minDuration
```

Có thể truyền chỉ `minDuration`, chỉ `keyParticipant`, hoặc cả hai.

### Ví dụ

```http
GET /api/v1/events/A1B2C3/suggestions?minDuration=120
GET /api/v1/events/A1B2C3/suggestions?keyParticipant=Huy
GET /api/v1/events/A1B2C3/suggestions?keyParticipant=Huy&minDuration=120
```

### Response

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Tìm khung giờ phù hợp thành công",
  "value": {
    "suggestedSlots": [
      {
        "specificDate": "2026-09-10",
        "dayOfWeek": null,
        "startTime": "08:00",
        "endTime": "10:00",
        "participantCount": 7,
        "totalParticipants": 8
      },
      {
        "specificDate": "2026-09-11",
        "dayOfWeek": null,
        "startTime": "14:00",
        "endTime": "16:30",
        "participantCount": 8,
        "totalParticipants": 8
      }
    ]
  }
}
```

FE dùng `suggestedSlots` để vẽ khung highlight trên Heatmap.

---

# 7. Chỉnh sửa Event

## PUT `/api/v1/events/{shortCode}`

### Authentication

Admin Required.

Không truyền `adminUsername` hoặc `adminPassword` trong Request Body. BE xác định Admin thông qua Bearer Token.

### Request - Dates

```json
{
  "title": "Họp nhóm SWD - Updated",
  "eventType": 1,
  "availableDates": [
    "2026-09-15",
    "2026-09-16"
  ],
  "availableWeekdays": [],
  "dailyStartTime": "09:00",
  "dailyEndTime": "18:00"
}
```

### Request - Weekdays

```json
{
  "title": "Weekly Meeting",
  "eventType": 2,
  "availableDates": [],
  "availableWeekdays": [1, 3, 5],
  "dailyStartTime": "09:00",
  "dailyEndTime": "17:00"
}
```

### BE xử lý khi thay đổi ngày hoặc giờ

Nếu Admin xóa ngày, BE xóa `EventAvailableDates` tương ứng và các `TimeSlots` hoặc `DayVotes` thuộc ngày đó.

Nếu Admin thu hẹp thời gian, các TimeSlot vượt biên sẽ được truncate nếu vẫn còn phần hợp lệ; nếu hoàn toàn nằm ngoài range mới thì xóa.

Tất cả xử lý trong cùng Transaction.

### Response

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Cập nhật sự kiện thành công",
  "value": {
    "revision": 14
  }
}
```

Sau khi transaction thành công:

```text
Revision++
→ SignalR EventUpdated
```

---

# 8. Chốt lịch họp

## POST `/api/v1/events/{shortCode}/finalize`

### Authentication

Admin Required.

### Điều kiện

```text
Event.Status == Open
```

### Request nhiều khung

```json
{
  "mode": "series",
  "slots": [
    { "startDate": "2026-09-10", "endDate": "2026-09-10", "startTime": "08:00", "endTime": "09:00" },
    { "startDate": "2026-09-11", "endDate": "2026-09-11", "startTime": "10:00", "endTime": "11:30" }
  ],
  "meetingUrl": null
}
```

- `series` là mặc định và chốt mọi khung. `backup` chốt khung đầu là giờ chính, các khung còn lại là giờ dự phòng.
- Sự kiện theo thứ dùng `dayOfWeek` và để trống `startDate`, `endDate`.
- Sự kiện theo ngày dùng `series`, `startTime: null` và `endTime: null`. `endDate` bao gồm ngày cuối. Mọi ngày trong dải phải thuộc sự kiện.

### Request tương thích - Dates Event

```json
{
  "specificDate": "2026-09-10",
  "dayOfWeek": null,
  "startTime": "08:00",
  "endTime": "09:00",
  "meetingUrl": "https://meet.google.com/abc-defg-hij"
}
```

### Request tương thích - Weekdays Event

```json
{
  "specificDate": null,
  "dayOfWeek": 1,
  "startTime": "08:00",
  "endTime": "09:00"
}
```

### BE Validate

```text
Requester.IsAdmin == true
Event.Status == Open
SpecificDate / DayOfWeek thuộc EventAvailableDates
StartTime < EndTime
Khoảng thời gian nằm trong DailyStartTime → DailyEndTime và theo bước 15 phút
Slots gồm 1–10 khung không chồng lấn
```

`meetingUrl` là trường tùy chọn cho cả hai loại sự kiện: link cuộc họp (Google Meet, Zoom, Teams...) admin tự dán vào. Meetly không gọi API Google để tạo phòng. Quy tắc xem mục 8.2. Bỏ trường này, gửi `null` hoặc chuỗi rỗng thì **giữ link đã gắn trước đó** qua `PUT /meeting-url` (FE hiện không gửi trường này khi chốt). Link sai → `422` và event **không** bị chốt.

### BE xử lý

BE lưu `FinalSlots`, cập nhật trạng thái `Finalized` và tăng `Revision` trong cùng transaction. Sau khi commit, BE phát `EventFinalized` và đưa email kết quả vào hàng đợi cho người đã đăng ký. Email liệt kê cả giờ dự phòng. File `invite.ics` và các link Google Calendar chứa các khung chính.

### Response

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Chốt lịch thành công",
  "value": {
    "status": 2,
    "finalSlots": [
      {
        "id": "d2ce58a6-981b-4cc3-bdef-043904396881",
        "order": 1,
        "role": "main",
        "startDate": "2026-09-10",
        "endDate": "2026-09-10",
        "dayOfWeek": null,
        "startTime": "08:00",
        "endTime": "09:00"
      }
    ],
    "finalSchedule": {
      "specificDate": "2026-09-10",
      "dayOfWeek": null,
      "startTime": "08:00",
      "endTime": "09:00"
    },
    "revision": 15,
    "meetingUrl": "https://meet.google.com/abc-defg-hij"
  }
}
```

---

# 8.1. Tải lịch họp (.ics)

## GET `/api/v1/events/{shortCode}/calendar.ics`

### Authentication

Không cần. Ai có link sự kiện đều tải được, giống `GET /events/{shortCode}`.

### Mô tả

Trả file iCalendar (RFC 5545) của lịch họp đã chốt, để thêm vào Google Calendar, Apple Calendar, Outlook. Không gọi API của Google, không cần OAuth.

- `DTSTART`/`DTEND` theo giờ địa phương kèm `TZID` là múi giờ của event (VD `Asia/Ho_Chi_Minh`, có khối `VTIMEZONE`). Múi giờ có đổi giờ mùa hè quanh thời điểm họp thì ghi theo UTC (`...Z`).
- Event lặp theo tuần: bắt đầu từ lần gặp gần nhất kể từ hôm nay, thêm `RRULE:FREQ=WEEKLY;BYDAY=..`.
- Mỗi khung chính có một `VEVENT` với `UID` cố định. Khung đầu dùng `{shortCode}@meetly`. Các khung sau dùng `{shortCode}-{order}@meetly`.
- Khung cả ngày dùng `VALUE=DATE` với `DTEND` là ngày sau ngày cuối của dải.
- Link Meet, nếu có, nằm trong `LOCATION` và phần mô tả của lời mời.

### Response - `200 OK`

Không bọc envelope `ApiResponse`.

```http
Content-Type: text/calendar; charset=utf-8
Content-Disposition: attachment; filename=meetly-A1B2C3.ics
```

```text
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Meetly//Meetly//VI
CALSCALE:GREGORIAN
METHOD:PUBLISH
BEGIN:VTIMEZONE
TZID:Asia/Ho_Chi_Minh
...
END:VTIMEZONE
BEGIN:VEVENT
UID:A1B2C3@meetly
DTSTAMP:20260905T020000Z
DTSTART;TZID=Asia/Ho_Chi_Minh:20260910T080000
DTEND;TZID=Asia/Ho_Chi_Minh:20260910T090000
SUMMARY:Họp nhóm SWD
DESCRIPTION:Lịch họp đã chốt trên Meetly.\nXem sự kiện: https://meetly-soon.vercel.app/e/A1B2C3
URL:https://meetly-soon.vercel.app/e/A1B2C3
END:VEVENT
END:VCALENDAR
```

### Lỗi

| Code | Khi nào |
|---|---|
| `404` | Sai `shortCode` |
| `409` | Event chưa chốt |

Lỗi trả về envelope `ApiResponse` như các API khác.

---

# 8.2. Link cuộc họp

## PUT `/api/v1/events/{shortCode}/meeting-url`

### Authentication

Admin Required.

### Mô tả

Thêm, sửa hoặc xoá link cuộc họp (`meetingUrl` ở cấp event). Dùng được cả khi event còn **Open** (chuẩn bị link trước) lẫn đã chốt; chốt lịch không làm mất link. Ai mở được event đều thấy link này.

### Request

```json
{ "meetingUrl": "https://zoom.us/j/123456789" }
```

Gửi `"meetingUrl": null` hoặc `""` để **xoá** link.

### Quy tắc `meetingUrl` (dùng chung với `POST /finalize`)

- Trim khoảng trắng hai đầu; rỗng → không có link.
- URL tuyệt đối, scheme `https`, không chứa khoảng trắng, không có phần `user@` trước host (chặn `javascript:`, `data:`, link giả dạng kiểu `https://evil.example@meet.google.com/...`).
- Tối đa 500 ký tự. Không giới hạn host.

### BE xử lý

```text
Validate Admin
       ↓
Validate meetingUrl
       ↓
Revision++
       ↓
Events.MeetingUrl = meetingUrl
       ↓
Commit Transaction
       ↓
SignalR MeetingUrlUpdated
```

Không gửi lại email khi chỉ đổi link.

### Response - `200 OK`

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Meeting link updated successfully",
  "value": { "meetingUrl": "https://zoom.us/j/123456789", "revision": 16 }
}
```

| Code | Khi nào |
|---|---|
| `401` | Không có token |
| `403` | Không phải admin của event |
| `404` | Sai `shortCode` |
| `422` | `meetingUrl` sai định dạng / quá dài |

---

# 9. SignalR liên quan đến API

## Hub

```text
/hubs/events
```

FE connect bằng `accessToken`.

## AvailabilityChanged và HeatmapUpdated

### Trigger

```text
PUT /events/{shortCode}/participants/me/availability
POST /events/{shortCode}/participants/access   (khi có participant mới)
```

BE gộp các thay đổi của cùng event trong cửa sổ ~300ms.

### `AvailabilityChanged` cho sự kiện theo giờ

Mỗi mục thay toàn bộ lịch của một người. Người mới tham gia có `timeSlots: []`. Áp từng mục theo `revision` của người đó hoặc revision của snapshot gần nhất. `revision` ngoài cùng là revision lớn nhất trong bản tin.

```json
{
  "shortCode": "A1B2C3",
  "revision": 13,
  "changes": [
    {
      "username": "Huy",
      "revision": 13,
      "timeSlots": [{ "specificDate": "2026-09-10", "dayOfWeek": null, "startTime": "08:00", "endTime": "09:00" }]
    }
  ]
}
```

### `HeatmapUpdated` cho sự kiện theo ngày

Áp toàn bộ heatmap nếu `revision` lớn hơn bản đang có. `HeatmapUpdated` và `EventUpdated` đều có `dayHeatmap`, cùng định dạng với GET event.

```json
{
  "shortCode": "A1B2C3",
  "revision": 13,
  "participants": [{ "username": "Huy" }, { "username": "Uyên" }],
  "heatmapGrid": [],
  "dayHeatmap": [{ "date": "2026-09-10", "participants": ["Huy"], "count": 1 }]
}
```

## EventUpdated

### Trigger

```text
PUT /events/{shortCode}
```

### Payload

```json
{
  "shortCode": "A1B2C3",
  "title": "Họp nhóm SWD - Updated",
  "eventType": 1,
  "availableDates": [
    "2026-09-15",
    "2026-09-16"
  ],
  "availableWeekdays": [],
  "dailyStartTime": "09:00",
  "dailyEndTime": "18:00",
  "heatmapGrid": [],
  "dayHeatmap": [],
  "revision": 14
}
```

`heatmapGrid` là lưới đã tính lại theo ngày/giờ mới (time slot thuộc ngày bị bỏ đã bị xoá).

## EventFinalized

### Trigger

```text
POST /events/{shortCode}/finalize
```

### Payload

Payload có `finalSlots` cùng định dạng với response của `POST /finalize`. `role: "main"` dùng cho mọi khung được đưa vào lịch, `role: "backup"` dùng cho các giờ dự phòng.

```json
{
  "shortCode": "A1B2C3",
  "status": 2,
  "finalSchedule": {
    "specificDate": "2026-09-10",
    "dayOfWeek": null,
    "startTime": "08:00",
    "endTime": "09:00"
  },
  "meetingUrl": "https://meet.google.com/abc-defg-hij",
  "revision": 15
}
```

## MeetingUrlUpdated

### Trigger

```text
PUT /events/{shortCode}/meeting-url
```

### Payload

```json
{
  "shortCode": "A1B2C3",
  "meetingUrl": "https://zoom.us/j/123456789",
  "revision": 16
}
```

`meetingUrl` là `null` khi admin xoá link. FE cập nhật `event.meetingUrl`.

---

# 10. Tổng hợp API

| Method | Endpoint | Auth | Chức năng |
|---|---|---|---|
| POST | `/api/v1/events` | No | Tạo Event + tạo Admin |
| GET | `/api/v1/events/{shortCode}` | No | Load Event + Heatmap |
| POST | `/api/v1/events/{shortCode}/participants/access` | No | Join/Login + lấy token |
| GET | `/api/v1/events/{shortCode}/participants/me` | User | Load lịch cá nhân |
| PUT | `/api/v1/events/{shortCode}/participants/me/availability` | User | Lưu/cập nhật lịch rảnh |
| GET | `/api/v1/events/{shortCode}/suggestions` | Admin | Gợi ý khung giờ |
| PUT | `/api/v1/events/{shortCode}` | Admin | Chỉnh sửa Event |
| POST | `/api/v1/events/{shortCode}/finalize` | Admin | Chốt lịch họp |
| PUT | `/api/v1/events/{shortCode}/meeting-url` | Admin | Thêm / sửa / xoá link cuộc họp (Open hoặc đã chốt) |
| GET | `/api/v1/events/{shortCode}/calendar.ics` | No | Tải file lịch họp đã chốt (.ics) |
| GET | `/api/v1/stats` | No | Số liệu công khai cho trang chủ |

## GET `/api/v1/stats`

Số liệu tổng hiện trên trang chủ. Chỉ đếm, không trả dữ liệu cá nhân. Server cache 10 phút và trả `Cache-Control: public, max-age=300`, nên con số có thể trễ vài phút.

```json
{
  "isSuccess": true,
  "code": 200,
  "message": "Stats loaded successfully",
  "value": {
    "events": 1284,
    "participants": 5310,
    "finalized": 642
  }
}
```

- `events`: số event đã tạo.
- `participants`: tổng lượt tham gia (một người vào 2 event tính 2 lượt).
- `finalized`: số event đã chốt lịch.

FE gọi bằng `fetch` thường (không qua axios) và ẩn dải số liệu nếu lỗi, để trang chủ không chuyển sang màn bảo trì khi server đang ngủ.

---

# 11. HTTP Status Codes

## `400 Bad Request`

Request không hợp lệ, ví dụ:

```text
StartTime >= EndTime
EventType không hợp lệ
Ngày không thuộc Event
```

## `401 Unauthorized`

```text
AccessToken thiếu
AccessToken hết hạn
Password không đúng
```

## `403 Forbidden`

Đã đăng nhập nhưng không có quyền, ví dụ Participant thường gọi API chỉnh sửa Event hoặc finalize.

## `404 Not Found`

```text
ShortCode không tồn tại
Participant không tồn tại
```

## `409 Conflict`

Ví dụ:

```text
Username đã tồn tại nhưng password không phù hợp
Event đã Finalized nhưng User cố cập nhật availability
Event đã Finalized nhưng Admin finalize lần nữa
```

## `422 Unprocessable Entity`

Request đúng format nhưng vi phạm business rule, ví dụ:

```text
SpecificDate không thuộc EventAvailableDates
DayOfWeek không thuộc EventAvailableDates
TimeSlot nằm ngoài DailyStartTime/DailyEndTime
```

---

# 12. Mapping API → Database

```text
POST /events
    │
    ├── Events
    ├── EventAvailableDates
    └── EventParticipants (Admin)
```

```text
POST /participants/access
    │
    └── EventParticipants
```

```text
PUT /participants/me/availability
    │
    ├── TimeSlots
    ├── EventEmails (nếu có email)
    └── Events.Revision++
```

```text
PUT /events/{shortCode}
    │
    ├── Events
    ├── EventAvailableDates
    ├── cleanup TimeSlots
    └── Events.Revision++
```

```text
POST /finalize
    │
    ├── Events.FinalDate / FinalDayOfWeek
    ├── Events.FinalStartTime
    ├── Events.FinalEndTime
    ├── Events.Status = Finalized
    ├── Events.Revision++
    └── EventEmails → gửi notification
```

---

# 13. Flow tổng thể FE ↔ BE

```text
ADMIN
  │
  │ POST /events
  ▼
Create Event + Admin
  │
  ├── shortCode
  ├── URL
  └── accessToken
       │
       ▼
GET /events/{shortCode}
       │
       ▼
Connect SignalR
       │
       ▼
Heatmap
```

```text
PARTICIPANT
  │
  │ ShortCode / Link
  ▼
POST /participants/access
  │
  ├── Create/Authenticate Participant
  ├── accessToken
  └── personal TimeSlots
       │
       ▼
Connect SignalR
       │
       ▼
GET Event
       │
       ▼
Heatmap
```

```text
Participant Save Availability
       │
       ▼
PUT /participants/me/availability
       │
       ├── Save TimeSlots
       ├── Revision++
       └── Commit
              │
              ▼
       AvailabilityChanged / HeatmapUpdated
              │
        ┌─────┼─────┐
        ▼     ▼     ▼
       FE A  FE B  FE C
```

```text
Admin Finalize
       │
       ▼
POST /finalize
       │
       ├── Status = Finalized
       ├── Save Final Schedule
       ├── Revision++
       ├── Send Emails
       └── EventFinalized
              │
        ┌─────┼─────┐
        ▼     ▼     ▼
       FE A  FE B  FE C
              │
              ▼
       Lock Heatmap
```

---

# 14. Ghi chú về Closed Status

Hiện tại chưa có API riêng để chuyển Event sang:

```text
Status = 3 (Closed)
```

Status này được giữ trong DB để mở rộng sau.

## Giới hạn tần suất (rate limit)

Vượt giới hạn trả `429` (envelope `ApiResponse`, có header `Retry-After`).

| Phạm vi | Giới hạn |
| :--- | :--- |
| Mọi request, theo IP | 300 / phút |
| `POST /events` | 10 / 10 phút / IP |
| `POST /events/{shortCode}/participants/access` | 10 / phút / IP + shortCode |
| Ghi dữ liệu đã đăng nhập (lưu lịch, sửa, chốt) | 120 / phút / IP |
| `POST /admin/auth/login` | 5 / 15 phút / IP |

Các endpoint `/admin` khác **không** tính vào trần chung 300/phút/IP: đang bị tấn công từ chính IP admin thì vẫn phải vào xem được. Chúng đã yêu cầu token admin nên không phải nguồn spam.

## IP bị chặn

IP của client lấy từ header cấu hình ở `ForwardedHeaders:ClientIpHeader` (trên Render là `CF-Connecting-IP`). Địa chỉ nội bộ hoặc của proxy không bao giờ bị chặn.

IP nằm trong danh sách chặn (admin chặn tay hoặc tự chặn ở chế độ Enforce) nhận `403` ở mọi endpoint, kể cả hub, trừ `/health`. Body vẫn là envelope `ApiResponse`, header `Cache-Control: no-store`. Chặn có thời hạn, hết hạn thì tự mở.

## API quản trị `/api/v1/admin`

Không dùng token sự kiện. Đăng nhập bằng mật khẩu quản trị để lấy token riêng (scheme `SiteAdmin`, audience `meetly-site-admin`), gửi qua `Authorization: Bearer <token>`. Token sự kiện gọi API admin nhận `401`, token admin gọi API sự kiện cũng bị từ chối. Mọi response có `Cache-Control: no-store`.

| Method | Đường dẫn | Ghi chú |
| :--- | :--- | :--- |
| `POST` | `auth/login` | Body `{ "password" }` → `{ accessToken, expiresAt }`. `401` sai mật khẩu, `503` máy chủ chưa cài đặt. |
| `GET` | `auth/me` | Kiểm tra token còn hạn. |
| `GET` | `overview?hours=` | Tổng số request, biểu đồ, top endpoint, top IP, sự cố gần đây, số liệu sự kiện. `hours` ∈ 1, 6, 24, 72, 168, 336. |
| `GET` | `routes?hours=` | Số request, lỗi, thời gian trung bình và lớn nhất theo endpoint. |
| `GET` | `ips?hours=&q=` | Hoạt động theo IP; `q` tìm theo tiền tố IP. |
| `GET` | `ips/{ip}` | Chi tiết một IP: 24 giờ gần nhất, sự cố, luật áp dụng. |
| `POST` | `ips/{ip}/unblock` | Gỡ mọi luật chặn đang áp dụng cho IP. |
| `GET` / `POST` | `ip-rules` | Liệt kê / thêm luật `{ value, kind: "block" \| "allow", reason?, minutes? }`. `value` là IP hoặc CIDR (IPv4 tối thiểu /16, IPv6 tối thiểu /32). Không cho chặn IP của chính người gọi (`422`). |
| `DELETE` | `ip-rules/{id}` | Xoá luật. |
| `GET` | `incidents?open=` | Danh sách sự cố, `open=true` chỉ lấy sự cố chưa xử lý. |
| `POST` | `incidents/{id}/ack`, `incidents/ack-all` | Đánh dấu đã xử lý. |
| `GET` / `PUT` | `settings` | Chế độ `Observe` / `Enforce`, ngưỡng phát hiện, thời gian chặn, tuỳ chọn Discord. Giá trị ngoài khoảng hợp lệ được kẹp lại. |
| `POST` | `discord/test` | Gửi tin thử; `409` nếu chưa có webhook. |
| `GET` | `events?q=&status=&cursor=&dir=&pageSize=` | Danh sách sự kiện phân trang theo con trỏ (keyset trên `CreatedAt, Id`, mới nhất trước). `pageSize` ∈ 10, 20, 50, 100 (khác thì về 20). `cursor` lấy từ `nextCursor`/`prevCursor` của lần trước; `dir` = `next` (mặc định) hoặc `prev`. Trả `{ items, total, nextCursor, prevCursor, pageSize }`, cursor `null` nghĩa là không còn trang theo hướng đó. |
| `DELETE` | `events/{shortCode}` | Xoá vĩnh viễn một sự kiện cùng người tham gia và lịch. |
| `POST` | `events/delete` | Xoá hàng loạt. Body `{ codes: string[] }` (tối đa 200), trả `{ deleted }`. |
