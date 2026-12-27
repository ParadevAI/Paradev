import type { UserContent } from "../../protocol/items";

/** `soft` joins the running turn only when the agent can take it, and never cancels the turn. */
export type PromptSteer = { expectedTurnId: string; soft?: boolean };

/**
 * `steer` is the user's key or setting. A pending approval always stops the
 * turn, and `softDefault` makes every other steer a soft one.
 */
export function promptSteer({
	runningTurnId,
	hasPendingApproval,
	steer,
	softDefault,
}: {
	runningTurnId: string | null;
	hasPendingApproval: boolean;
	steer: boolean;
	softDefault: boolean;
}): PromptSteer | undefined {
	if (!runningTurnId) return undefined;
	if (hasPendingApproval || (steer && !softDefault)) {
		return { expectedTurnId: runningTurnId };
	}
	return steer ? { expectedTurnId: runningTurnId, soft: true } : undefined;
}

export type OutboxEntryState = "queued" | "inflight" | "failed";

export type OutboxEntry = {
	commandId: string;
	clientId: string;
	content: UserContent[];
	steer?: PromptSteer;
	state: OutboxEntryState;
	attempts: number;
	lastError: string | null;
};

export type OutboxOptions = {
	send: (entry: OutboxEntry) => Promise<void>;
	canSend?: () => boolean;
	mintId?: () => string;
	maxAttempts?: number;
	/** How long a flush waits for a prompt that another flush is sending. */
	inflightWaitMs?: number;
};

export class Outbox {
	private entries = new Map<string, OutboxEntry>();
	private listeners = new Set<() => void>();
	private inflight = new Map<
		string,
		{ released: Promise<void>; release: () => void }
	>();
	private readonly send: OutboxOptions["send"];
	private readonly canSend: () => boolean;
	private readonly mintId: () => string;
	private readonly maxAttempts: number;
	private readonly inflightWaitMs: number;

	constructor(options: OutboxOptions) {
		this.send = options.send;
		this.canSend = options.canSend ?? (() => true);
		this.mintId = options.mintId ?? (() => crypto.randomUUID());
		this.maxAttempts = options.maxAttempts ?? 5;
		this.inflightWaitMs = options.inflightWaitMs ?? 5_000;
	}

	/** `clientId` keeps a prompt's row key from before it was sent, so its bubble stays in place. */
	enqueue(
		content: UserContent[],
		steer?: PromptSteer,
		clientId?: string,
	): OutboxEntry {
		const entry: OutboxEntry = {
			commandId: this.mintId(),
			clientId:
				clientId && !this.entries.has(clientId) ? clientId : this.mintId(),
			content,
			...(steer ? { steer } : {}),
			state: "queued",
			attempts: 0,
			lastError: null,
		};
		this.entries.set(entry.clientId, entry);
		this.notify();
		return entry;
	}

	async flush(): Promise<void> {
		for (const clientId of [...this.entries.keys()]) {
			if (!this.canSend()) break;
			const entry = this.entries.get(clientId);
			if (!entry) continue;
			if (entry.state === "inflight") {
				await this.waitForInflight(clientId);
				continue;
			}
			if (entry.attempts >= this.maxAttempts) continue;
			this.update(entry.clientId, {
				state: "inflight",
				attempts: entry.attempts + 1,
			});
			const release = this.hold(clientId);
			try {
				await this.send(this.entries.get(entry.clientId) ?? entry);
				const current = this.entries.get(entry.clientId);
				if (current && current.state === "inflight") {
					this.update(entry.clientId, { state: "queued", lastError: null });
				}
			} catch (error) {
				this.update(entry.clientId, {
					state: "failed",
					lastError: error instanceof Error ? error.message : String(error),
				});
			} finally {
				release();
			}
		}
	}

	confirm(clientId: string): boolean {
		return this.remove(clientId);
	}

	retry(clientId: string): void {
		const entry = this.entries.get(clientId);
		if (entry && entry.state === "failed") {
			this.update(clientId, { state: "queued", attempts: 0 });
		}
	}

	discard(clientId: string): boolean {
		return this.remove(clientId);
	}

	private remove(clientId: string): boolean {
		const removed = this.entries.delete(clientId);
		this.inflight.get(clientId)?.release();
		if (removed) this.notify();
		return removed;
	}

	private hold(clientId: string): () => void {
		let resolve = () => {};
		const released = new Promise<void>((done) => {
			resolve = done;
		});
		const release = () => {
			resolve();
			if (this.inflight.get(clientId)?.release === release)
				this.inflight.delete(clientId);
		};
		this.inflight.set(clientId, { released, release });
		return release;
	}

	private waitForInflight(clientId: string): Promise<void> {
		const held = this.inflight.get(clientId);
		if (!held) return Promise.resolve();
		return new Promise((resolve) => {
			const timer = setTimeout(resolve, this.inflightWaitMs);
			void held.released.then(() => {
				clearTimeout(timer);
				resolve();
			});
		});
	}

	snapshot(): OutboxEntry[] {
		return [...this.entries.values()];
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private update(clientId: string, patch: Partial<OutboxEntry>): void {
		const entry = this.entries.get(clientId);
		if (!entry) return;
		this.entries.set(clientId, { ...entry, ...patch });
		this.notify();
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}
