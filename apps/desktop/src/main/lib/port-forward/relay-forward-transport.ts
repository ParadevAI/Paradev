import type { Duplex } from "node:stream";
import type { ForwardTarget } from "shared/types";
import { MuxSession } from "./mux-session";
import type { ForwardTransport } from "./types";

export interface RelayForwardTransportOptions {
	/** Dev only: the local gate answers on `*.localhost`, which Node does not resolve. */
	resolveLocalhostSubdomains?: boolean;
	getToken: (target: ForwardTarget) => Promise<string | null>;
}

/**
 * Forwards over one mux session per (host, workspace), spliced through
 * the relay's per-stream dial-back exactly like a terminal stream, or
 * through the sandbox gate for a cloud workspace. The first
 * connection after selecting a workspace pays the relay dial; every later
 * connection is an OPEN frame on the warm session.
 */
export class RelayForwardTransport implements ForwardTransport {
	readonly kind = "relay" as const;
	private readonly sessions = new Map<string, MuxSession>();
	private closures = 0;

	constructor(private readonly options: RelayForwardTransportOptions) {}

	async probe(target: ForwardTarget): Promise<void> {
		// Establish the mux session now, so a host without forwarding support
		// errors the row at sync time and the first connection is one OPEN
		// frame on an already-warm pipe instead of a relay dial.
		await (await this.session(target)).ready;
	}

	async openStream(target: ForwardTarget): Promise<Duplex> {
		const session = await this.session(target);
		await session.ready;
		return session.openStream(target.remotePort);
	}

	/** Evicts at once, so a forward made before the close lands cannot reuse a session. */
	closeAll(): void {
		const sessions = [...this.sessions.values()];
		this.sessions.clear();
		this.closures++;
		for (const session of sessions) session.close();
	}

	private liveSession(key: string): MuxSession | null {
		const existing = this.sessions.get(key);
		return existing && !existing.isDead ? existing : null;
	}

	private async session(target: ForwardTarget): Promise<MuxSession> {
		const key = `${target.hostUrl}|${target.workspaceId}`;
		const existing = this.liveSession(key);
		if (existing) return existing;

		const closuresAtStart = this.closures;
		const token = await this.options.getToken(target);
		if (!token || this.closures !== closuresAtStart) {
			throw new Error("Not signed in");
		}
		const opened = this.liveSession(key);
		if (opened) return opened;
		const url = new URL(`${target.hostUrl}/fwd`);
		if (url.protocol === "http:") url.protocol = "ws:";
		if (url.protocol === "https:") url.protocol = "wss:";
		url.searchParams.set("workspaceId", target.workspaceId);
		url.searchParams.set("token", token);
		const headers =
			this.options.resolveLocalhostSubdomains &&
			url.hostname.endsWith(".localhost")
				? { host: url.host }
				: undefined;
		if (headers) url.hostname = "127.0.0.1";

		const session = new MuxSession(url.toString(), {
			headers,
			onClosed: () => {
				if (this.sessions.get(key) === session) this.sessions.delete(key);
			},
		});
		this.sessions.set(key, session);
		return session;
	}
}
