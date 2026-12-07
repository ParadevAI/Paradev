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

export type OutboxSender = {
	send: (entry: OutboxEntry) => Promise<void>;
	canSend?: () => boolean;
};

export type OutboxOptions = Partial<OutboxSender> & {
	mintId?: () => string;
	maxAttempts?: number;
};

export class Outbox {
	private entries = new Map<string, OutboxEntry>();
	private listeners = new Set<() => void>();
	private senders: OutboxSender[];
	private generation = 0;
	private readonly mintId: () => string;
	private readonly maxAttempts: number;

	constructor(options: OutboxOptions = {}) {
		this.senders = options.send
			? [{ send: options.send, canSend: options.canSend }]
			: [];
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

	/** The last attached sender sends. On a change of sender, a send left unanswered goes again under the same ids, with room for one attempt. */
	attach(sender: OutboxSender): () => void {
		this.senders.push(sender);
		this.changeSender();
		return () => {
			const index = this.senders.lastIndexOf(sender);
			if (index === -1) return;
			this.senders.splice(index, 1);
			if (index < this.senders.length) return;
			this.changeSender();
			void this.flush();
		};
	}

	isIdle(): boolean {
		return this.senders.length === 0 && this.entries.size === 0;
	}

	private changeSender(): void {
		this.generation += 1;
		for (const entry of this.entries.values()) {
			if (entry.state !== "inflight") continue;
			this.entries.set(entry.clientId, {
				...entry,
				state: "queued",
				attempts: Math.min(entry.attempts, this.maxAttempts - 1),
			});
		}
		this.notify();
	}

	async flush(): Promise<void> {
		for (const clientId of [...this.entries.keys()]) {
			const sender = this.senders.at(-1);
			if (!sender || !(sender.canSend?.() ?? true)) break;
			const generation = this.generation;
			const entry = this.entries.get(clientId);
			if (!entry || entry.state === "inflight") continue;
			if (entry.attempts >= this.maxAttempts) continue;
			this.update(entry.clientId, {
				state: "inflight",
				attempts: entry.attempts + 1,
			});
			try {
				await sender.send(this.entries.get(entry.clientId) ?? entry);
				if (this.generation !== generation) return;
				const current = this.entries.get(entry.clientId);
				if (current && current.state === "inflight") {
					this.update(entry.clientId, { state: "queued", lastError: null });
				}
			} catch (error) {
				if (this.generation !== generation) return;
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
