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
};

export class Outbox {
	private entries = new Map<string, OutboxEntry>();
	private listeners = new Set<() => void>();
	private readonly send: OutboxOptions["send"];
	private readonly canSend: () => boolean;
	private readonly mintId: () => string;
	private readonly maxAttempts: number;

	constructor(options: OutboxOptions) {
		this.send = options.send;
		this.canSend = options.canSend ?? (() => true);
		this.mintId = options.mintId ?? (() => crypto.randomUUID());
		this.maxAttempts = options.maxAttempts ?? 5;
	}

	enqueue(content: UserContent[], steer?: PromptSteer): OutboxEntry {
		const entry: OutboxEntry = {
			commandId: this.mintId(),
			clientId: this.mintId(),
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

	/** Takes back entries an earlier outbox did not send. An unanswered send is queued again under the same ids. */
	restore(entries: readonly OutboxEntry[]): void {
		if (entries.length === 0) return;
		for (const entry of entries) {
			if (this.entries.has(entry.clientId)) continue;
			this.entries.set(
				entry.clientId,
				entry.state === "inflight"
					? {
							...entry,
							state: "queued",
							attempts: Math.min(entry.attempts, this.maxAttempts - 1),
						}
					: entry,
			);
		}
		this.notify();
	}

	async flush(): Promise<void> {
		for (const clientId of [...this.entries.keys()]) {
			if (!this.canSend()) break;
			const entry = this.entries.get(clientId);
			if (!entry || entry.state === "inflight") continue;
			if (entry.attempts >= this.maxAttempts) continue;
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
			}
		}
	}

	confirm(clientId: string): boolean {
		const removed = this.entries.delete(clientId);
		if (removed) this.notify();
		return removed;
	}

	retry(clientId: string): void {
		const entry = this.entries.get(clientId);
		if (entry && entry.state === "failed") {
			this.update(clientId, { state: "queued", attempts: 0 });
		}
	}

	discard(clientId: string): boolean {
		const removed = this.entries.delete(clientId);
		if (removed) this.notify();
		return removed;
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
