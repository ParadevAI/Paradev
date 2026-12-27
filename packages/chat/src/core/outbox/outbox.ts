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
	private inflightWaiters = new Map<string, Set<() => void>>();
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
		for (const { clientId, attempts } of [...this.entries.values()]) {
			if (!this.canSend()) break;
			const entry = this.entries.get(clientId);
			if (!entry) continue;
			if (entry.state === "inflight") {
				await this.waitForInflight(clientId);
				continue;
			}
			const sentByOtherFlush = entry.attempts !== attempts;
			if (sentByOtherFlush || entry.attempts >= this.maxAttempts) continue;
			this.inflightWaiters.set(clientId, new Set());
			this.update(entry.clientId, {
				state: "inflight",
				attempts: entry.attempts + 1,
			});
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
				this.release(clientId);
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
		this.release(clientId);
		if (removed) this.notify();
		return removed;
	}

	private release(clientId: string): void {
		const waiters = this.inflightWaiters.get(clientId);
		this.inflightWaiters.delete(clientId);
		for (const resume of waiters ?? []) resume();
	}

	private waitForInflight(clientId: string): Promise<void> {
		const waiters = this.inflightWaiters.get(clientId);
		if (!waiters) return Promise.resolve();
		return new Promise((resolve) => {
			const resume = () => {
				clearTimeout(timer);
				waiters.delete(resume);
				resolve();
			};
			const timer = setTimeout(resume, this.inflightWaitMs);
			waiters.add(resume);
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
