import type { RealtimeEvent } from "../api-types/api-types.ts";
import { isUnauthorized, retryDelayMs } from "../http/http.ts";

export type ConnectionState = "connecting" | "connected" | "reconnecting";

/** What the channel sends (infra/cloudflare channel-log): `hello` on every connection, then events by seq. */
type Frame =
	| { type: "hello"; channel: string; seq: number; resumed: boolean }
	/** `ephemeral` (someone typing): live only, its seq the channel's latest, so it neither moves nor repeats one. */
	| {
			type: "event";
			channel: string;
			seq: number;
			data: RealtimeEvent;
			ephemeral?: true;
	  };

/** The subprotocol the realtime Worker answers with; the token travels next to it (browsers can't set headers). */
const PROTOCOL = "chats-realtime";
/** Asks the person's channel for their chats' events too; without it the Worker sends only the person's own. */
const GROUPS_PARAM = "groups";
/** The Worker closes a socket whose token ran out with this; the client fetches a fresh token and reconnects. */
const TOKEN_EXPIRED = 4001;
/** A token this close to expiring is replaced before connecting, so a socket doesn't open only to be closed. */
const TOKEN_MARGIN_MS = 30_000;
/** A socket open at least this long dropped by chance, so the client reconnects without the backoff built up before. */
const STABLE_MS = 30_000;

interface Timing {
	/** Delay before reconnect attempt `n` (1-based); `err` is why the token couldn't be fetched, when that's why. */
	retryMs(attempt: number, err?: unknown): number;
	/** How often the open socket is pinged (the channel answers without waking up). */
	pingMs: number;
	/** A socket that heard nothing, not even a pong, for this long is presumed dead (a laptop that slept) and replaced. */
	silentMs: number;
	/** After the app comes back (`check`), a socket that doesn't answer its ping within this long is replaced. */
	probeMs: number;
}

const DEFAULT_TIMING: Timing = {
	retryMs: (n, err) => retryDelayMs(err, n),
	pingMs: 25_000,
	silentMs: 60_000,
	probeMs: 3_000,
};

/** Seconds-since-epoch expiry from a JWT's payload; 0 (already expired) when it can't be read. */
export function tokenExpiry(token: string): number {
	try {
		const payload = JSON.parse(
			atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")),
		) as { exp?: unknown };
		return typeof payload.exp === "number" ? payload.exp : 0;
	} catch {
		return 0;
	}
}

/**
 * One frame on a channel whose last seen seq is `lastSeq`. Events at or below it are repeats (dropped); a `hello` that
 * didn't resume means events may be missing and the caller must re-bootstrap. Pure, so the resume rules are testable.
 */
export function readFrame(
	lastSeq: number | null,
	frame: Frame,
): { lastSeq: number; event?: RealtimeEvent; resync?: true } {
	if (frame.type === "hello")
		return frame.resumed
			? { lastSeq: lastSeq ?? frame.seq }
			: { lastSeq: frame.seq, resync: true };
	if (frame.ephemeral)
		return { lastSeq: lastSeq ?? frame.seq, event: frame.data };
	if (lastSeq !== null && frame.seq <= lastSeq) return { lastSeq };
	return { lastSeq: frame.seq, event: frame.data };
}

type Socket = Pick<WebSocket, "send" | "close" | "addEventListener"> & {
	readyState: number;
};
export type SocketFactory = (url: string, protocols: string[]) => Socket;

interface Options {
	/** The Worker's realtime base, e.g. `ws://localhost:8787/realtime`; the socket is at `<url>/<channel>`. */
	url: string;
	/** A token from the API (`/realtime/token`) and the channels it lists. */
	getToken: () => Promise<{ token: string; channels: string[] }>;
	onEvent: (event: RealtimeEvent) => void;
	onState: (state: ConnectionState) => void;
	/** Whether a socket pinged by `check` is still to answer: it may have died while the app was away. */
	onChecking?: (checking: boolean) => void;
	/** Events may have been missed and can't be replayed (a first connection, or a gap older than the channel keeps). */
	onResync: () => void;
	onUnauthorized: () => void;
	socket?: SocketFactory;
	timing?: Timing;
	now?: () => number;
}

interface Ticket {
	token: string;
	/** The person's own channel. */
	channel: string;
	/** Seconds since the epoch. */
	exp: number;
}

/**
 * Live events from the realtime Worker: one websocket, on the person's own channel, which carries the events of every
 * chat they are in. It reconnects with backoff and resumes from its last seq, so a short drop replays exactly what was
 * missed; only a first connection or a gap too old to replay asks for a re-bootstrap (`onResync`).
 */
export function connectRealtime(opts: Options) {
	const timing = opts.timing ?? DEFAULT_TIMING;
	const now = opts.now ?? Date.now;
	const open: SocketFactory =
		opts.socket ?? ((url, protocols) => new WebSocket(url, protocols));
	const base = opts.url.replace(/\/+$/, "");
	let ticket: Ticket | null = null;
	let stopped = false;
	let everConnected = false;
	let socket: Socket | null = null;
	/** The last event seq this client has; sent as `since` on reconnect so the channel replays only what's missing. */
	let lastSeq: number | null = null;
	/** Hello received on the current socket. */
	let connected = false;
	/** When the current socket said hello: only one that stayed up resets the backoff. */
	let openedAt: number | null = null;
	let attempt = 0;
	let retry: ReturnType<typeof setTimeout> | null = null;
	/** The API refused or didn't answer the last token request: `check` waits its backoff out rather than asking again. */
	let tokenFailed = false;
	let heardAt = now();
	/** The socket `check` pinged and is waiting to hear from; cleared by anything it sends. */
	let probing: Socket | null = null;
	let checking = false;

	function report() {
		if (connected) everConnected = true;
		opts.onState(
			connected ? "connected" : everConnected ? "reconnecting" : "connecting",
		);
		reportChecking();
	}

	function reportChecking() {
		if ((probing !== null) === checking) return;
		checking = !checking;
		opts.onChecking?.(checking);
	}

	function stop() {
		stopped = true;
		close();
		clearInterval(heartbeat);
	}

	/** A current token, fetching one when there's none or it's about to expire. */
	async function currentTicket(): Promise<Ticket> {
		if (ticket && ticket.exp * 1000 - now() > TOKEN_MARGIN_MS) return ticket;
		const { token, channels } = await opts.getToken();
		const channel = channels.find((name) => name.startsWith("user:"));
		if (!channel) throw new Error("The realtime token lists no user channel");
		ticket = { token, channel, exp: tokenExpiry(token) };
		return ticket;
	}

	/**
	 * Lets go of the socket. Its close event is ignored from here on: a socket closed from this side reports closing
	 * only once the other side answers, which a dead connection never does.
	 */
	function close() {
		if (retry) clearTimeout(retry);
		retry = null;
		const closing = socket;
		socket = null;
		connected = false;
		probing = null;
		closing?.close();
	}

	function scheduleReconnect(err?: unknown) {
		if (stopped || retry) return;
		// A channel that says hello and drops at once (an evicted or refusing channel) keeps backing off.
		if (openedAt !== null && now() - openedAt >= STABLE_MS) attempt = 0;
		openedAt = null;
		attempt++;
		retry = setTimeout(
			() => {
				retry = null;
				void connect();
			},
			timing.retryMs(attempt, err),
		);
	}

	async function connect() {
		let current: Ticket;
		try {
			current = await currentTicket();
			tokenFailed = false;
		} catch (err) {
			if (stopped) return;
			if (isUnauthorized(err)) {
				stop();
				return opts.onUnauthorized();
			}
			tokenFailed = true;
			return scheduleReconnect(err);
		}
		if (stopped) return;
		const since = lastSeq === null ? "" : `&since=${lastSeq}`;
		const opened = open(
			`${base}/${encodeURIComponent(current.channel)}?${GROUPS_PARAM}=1${since}`,
			[PROTOCOL, current.token],
		);
		socket = opened;
		heardAt = now();
		opened.addEventListener("message", (message) => {
			if (socket !== opened) return;
			heardAt = now();
			if (probing) {
				probing = null;
				reportChecking();
			}
			if (message.data === "pong") return;
			const frame = JSON.parse(String(message.data)) as Frame;
			const read = readFrame(lastSeq, frame);
			lastSeq = read.lastSeq;
			if (frame.type === "hello") {
				connected = true;
				openedAt = now();
				// The resync's bootstrap starts before "connected" is heard, so a status built from both never reads live between.
				if (read.resync) opts.onResync();
				report();
			}
			if (read.event) opts.onEvent(read.event);
		});
		opened.addEventListener("close", (event) => {
			if (socket !== opened) return;
			// An expired token, or a refused upgrade (which looks like a close before any hello): try a fresh token.
			const expired = (event as CloseEvent).code === TOKEN_EXPIRED;
			if (expired || !connected) ticket = null;
			// What closed an expired socket is often a message, which others read a second later. Read markers aren't
			// replayed, so the client is back at once to hear them.
			if (expired && openedAt !== null && now() - openedAt >= STABLE_MS)
				return reconnectNow();
			close();
			report();
			scheduleReconnect();
		});
	}

	/** Replaces the socket now, without the backoff a drop waits for, resuming from its last seq. */
	function reconnectNow() {
		close();
		attempt = 0;
		openedAt = null;
		report();
		void connect();
	}

	/**
	 * The app came back to the foreground (or the window got focus). A suspended app's socket may have died without a
	 * close event, which the heartbeat would notice only after `silentMs`; so it is pinged now and replaced if it says
	 * nothing within `probeMs`, and one waiting out its backoff reconnects at once.
	 */
	function check() {
		if (stopped) return;
		if (!socket) {
			if (retry && !tokenFailed) reconnectNow();
			return;
		}
		if (socket.readyState === 1) socket.send("ping");
		else if (socket.readyState !== 0) return reconnectNow();
		// A socket still connecting gets as long as an open one to say something (its hello).
		const probed = socket;
		probing = probed;
		reportChecking();
		setTimeout(() => {
			if (!stopped && probing === probed) reconnectNow();
		}, timing.probeMs);
	}

	const heartbeat = setInterval(() => {
		if (socket?.readyState !== 1) return;
		if (now() - heardAt > timing.silentMs) {
			close();
			report();
			scheduleReconnect();
		} else socket.send("ping");
	}, timing.pingMs);

	opts.onState("connecting");
	void connect();

	return { disconnect: stop, check };
}
