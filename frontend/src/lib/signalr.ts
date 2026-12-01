import { HttpTransportType, HubConnectionBuilder, HubConnectionState, LogLevel, type HubConnection } from "@microsoft/signalr"

import { env } from "@/lib/env"
import { useParticipantStore } from "@/features/participants/store"

/**
 * Giữ 1 `HubConnection` duy nhất cho mỗi `shortCode` (đếm refCount) để các feature
 * dùng chung, tránh mở nhiều WebSocket tới cùng hub. Dùng qua `useEventHubConnection`.
 *
 * Kết nối không bao giờ tự bỏ cuộc: lần mở đầu lỗi (VD server Render đang ngủ) thì thử lại,
 * tự kết nối lại thì thử mãi, lỡ đóng hẳn thì mở lại. Mỗi lần nối lại sau khi đã rớt, các nơi
 * đăng ký `onEventHubResync` được báo để tải lại dữ liệu đã lỡ trong lúc mất kết nối.
 *
 * Nối thẳng bằng WebSocket, bỏ bước negotiate: nhanh hơn một lượt gọi mạng và không cần sticky session
 * khi chạy nhiều instance. Đổi lại không dùng được stateful reconnect (thư viện chỉ bật nó qua negotiate);
 * tin lỡ trong lúc rớt đã được bù bằng `onEventHubResync`.
 */

type Listener = () => void;

/** Phần của `HubConnection` mà đoạn quản lý kết nối cần; test truyền bản giả vào */
export type ManagedConnection = Pick<HubConnection, "state" | "start" | "invoke" | "onreconnecting" | "onreconnected" | "onclose">;

/** Chờ trước lần thử thứ `attempt` (0 = lần đầu): giãn dần rồi giữ ở 30 giây */
const RETRY_DELAYS_MS = [0, 2_000, 5_000, 10_000, 20_000, 30_000];

export function retryDelayMs(attempt: number): number {
  return RETRY_DELAYS_MS[Math.min(Math.max(attempt, 0), RETRY_DELAYS_MS.length - 1)];
}

/** Thời điểm hết hạn (ms) đọc từ claim `exp` của JWT; null nếu không đọc được */
export function tokenExpiresAtMs(token: string): number | null {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const exp = (JSON.parse(atob(payload)) as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string, now = Date.now()): boolean {
  const expiresAt = tokenExpiresAtMs(token);
  return expiresAt !== null && expiresAt <= now;
}

export interface ConnectionKeeper {
  /** Mở lại ngay nếu đang chờ thử lại (tab hiện lại, có mạng lại) */
  wake(): void;
  /** Ngừng thử lại; gọi trước khi stop kết nối */
  dispose(): void;
}

/**
 * Mở kết nối, join group, và giữ nó sống. `onResync` chạy mỗi lần nối lại thành công sau khi đã
 * từng kết nối được (không chạy ở lần mở đầu: dữ liệu vừa tải xong, không có gì để bù).
 * `onLive` báo khi kết nối thông (đã join group) hoặc rớt, để giao diện hiện trạng thái.
 */
export function keepConnected(
  connection: ManagedConnection,
  shortCode: string,
  onResync: () => void,
  timers: { set: typeof setTimeout; clear: typeof clearTimeout } = { set: setTimeout, clear: clearTimeout },
  onLive: (live: boolean) => void = () => {},
): ConnectionKeeper {
  let disposed = false;
  let attempt = 0;
  let connectedOnce = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let connecting = false;

  async function join() {
    try {
      await connection.invoke("JoinEvent", shortCode);
    } catch (error) {
      console.error("SignalR JoinEvent failed:", error);
    }
  }

  function scheduleRetry() {
    if (disposed || timer !== null) return;
    timer = timers.set(() => {
      timer = null;
      void connect();
    }, retryDelayMs(attempt));
    attempt += 1;
  }

  async function connect() {
    if (disposed || connecting || connection.state !== HubConnectionState.Disconnected) return;
    connecting = true;
    try {
      await connection.start();
    } catch (error) {
      connecting = false;
      if (attempt === 0) console.warn("SignalR connection failed, retrying:", error);
      scheduleRetry();
      return;
    }
    connecting = false;
    if (disposed) return;
    attempt = 0;
    await join();
    onLive(true);
    if (connectedOnce) onResync();
    connectedOnce = true;
  }

  // Tự kết nối lại xong: group không tự join lại, và các bản tin trong lúc rớt đã mất
  connection.onreconnecting(() => onLive(false));
  connection.onreconnected(async () => {
    await join();
    onLive(true);
    onResync();
  });

  // Đóng hẳn (server đóng không cho nối lại, hoặc lỗi lạ): mở lại từ đầu, trừ khi chính ta đóng
  connection.onclose(() => {
    if (disposed) return;
    onLive(false);
    scheduleRetry();
  });

  void connect();

  return {
    wake() {
      if (disposed || timer === null) return;
      timers.clear(timer);
      timer = null;
      void connect();
    },
    dispose() {
      disposed = true;
      if (timer !== null) timers.clear(timer);
      timer = null;
    },
  };
}

interface HubEntry {
  connection: HubConnection;
  /** Token mới nhất của người đang xem; mỗi lần (nối lại) kết nối đều đọc lại */
  accessToken: string;
  keeper: ConnectionKeeper;
  refCount: number;
  /** Đã kết nối và join group, đang nhận cập nhật trực tiếp */
  live: boolean;
  listeners: Set<Listener>;
  resyncListeners: Set<Listener>;
}

const entries = new Map<string, HubEntry>();
/** Báo khi trạng thái `live` của bất kỳ event nào đổi; dùng chung để không phụ thuộc thứ tự tạo entry */
const liveListeners = new Set<Listener>();

function getOrCreateEntry(shortCode: string, accessToken: string): HubEntry {
  const existing = entries.get(shortCode);
  if (existing) return existing;

  const entry = { accessToken } as HubEntry;
  const connection = new HubConnectionBuilder()
    .withUrl(env.signalRHubUrl, {
      accessTokenFactory: () => tokenFor(entry),
      skipNegotiation: true,
      transport: HttpTransportType.WebSockets,
    })
    // Không trả null nên không bao giờ bỏ cuộc (mặc định bỏ sau 4 lần, khoảng 40 giây)
    .withAutomaticReconnect({ nextRetryDelayInMilliseconds: ({ previousRetryCount }) => retryDelayMs(previousRetryCount) })
    .configureLogging(import.meta.env.DEV ? LogLevel.Warning : LogLevel.Error)
    .build();

  const resyncListeners = new Set<Listener>();
  const keeper = keepConnected(
    connection,
    shortCode,
    () => resyncListeners.forEach((listener) => listener()),
    undefined,
    (live) => {
      if (entry.live === live) return;
      entry.live = live;
      liveListeners.forEach((listener) => listener());
    },
  );
  Object.assign(entry, { connection, keeper, refCount: 0, live: false, listeners: new Set(), resyncListeners });
  entries.set(shortCode, entry);
  return entry;
}

/**
 * Token cho lần kết nối này. Token đã hết hạn thì server chắc chắn từ chối, và WebSocket không cho
 * đọc mã 401, nên tự kiểm tra: hết hạn thì đưa về màn định danh như khi REST trả 401 (axios.ts),
 * thay vì thử lại mãi với token cũ.
 */
function tokenFor(entry: HubEntry): string {
  const token = entry.accessToken;
  if (isTokenExpired(token)) {
    const session = useParticipantStore.getState();
    // Chỉ đá phiên đang dùng đúng token này, không đụng phiên mới hơn
    if (session.auth?.accessToken === token) session.resetSession();
    throw new Error("SignalR access token expired");
  }
  return token;
}

// Tab hiện lại hoặc có mạng lại: thử ngay thay vì chờ hết lượt giãn (có thể tới 30 giây)
if (typeof window !== "undefined") {
  const wakeAll = () => entries.forEach((entry) => entry.keeper.wake());
  window.addEventListener("online", wakeAll);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") wakeAll();
  });
}

/** Snapshot cho `useSyncExternalStore` */
export function getEventHubConnection(shortCode: string): HubConnection | null {
  return entries.get(shortCode)?.connection ?? null;
}

/** `false` khi đang mở kết nối hoặc đã rớt và đang thử lại; `true` khi chưa có kết nối nào (không có gì để báo) */
export function isEventHubLive(shortCode: string): boolean {
  return entries.get(shortCode)?.live ?? true;
}

export function subscribeEventHubLive(listener: Listener): () => void {
  liveListeners.add(listener);
  return () => liveListeners.delete(listener);
}

/** Báo khi kết nối vừa nối lại sau khi rớt, để tải lại dữ liệu đã lỡ. Trả về hàm hủy đăng ký. */
export function onEventHubResync(shortCode: string, listener: Listener): () => void {
  const entry = entries.get(shortCode);
  if (!entry) return () => {};
  entry.resyncListeners.add(listener);
  return () => entry.resyncListeners.delete(listener);
}

/** Giữ 1 connection cho `shortCode`; chỉ đóng khi không còn ai giữ. Trả về hàm hủy đăng ký. */
export function subscribeEventHubConnection(
  shortCode: string,
  accessToken: string,
  onChange: Listener,
): () => void {
  const entry = getOrCreateEntry(shortCode, accessToken);
  entry.accessToken = accessToken;
  entry.refCount += 1;
  entry.listeners.add(onChange);
  onChange();

  return () => {
    entry.listeners.delete(onChange);
    entry.refCount -= 1;
    if (entry.refCount > 0) return;

    entries.delete(shortCode);
    liveListeners.forEach((listener) => listener());
    entry.keeper.dispose();
    const leave =
      entry.connection.state === HubConnectionState.Connected
        ? entry.connection.invoke("LeaveEvent", shortCode).catch(() => {})
        : Promise.resolve();
    void leave.finally(() => entry.connection.stop());
  };
}
