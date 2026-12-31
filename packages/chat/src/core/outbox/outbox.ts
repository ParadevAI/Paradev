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
	private flushing = false;
	private readonly tried = new Set<string>();

	constructor(options: OutboxOptions) {
		this.send = options.send;
		this.canSend = options.canSend ?? (() => true);
		this.mintId = options.mintId ?? (() => crypto.randomUUID());
		this.maxAttempts = options.maxAttempts ?? 5;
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

	/** One send at a time, oldest first. A flush during another leaves its prompts to that one. */
	async flush(): Promise<void> {
		if (this.flushing) return;
		this.flushing = true;
		this.tried.clear();
		try {
			for (
				let entry = this.nextUntried();
				entry && this.canSend();
				entry = this.nextUntried()
			) {
				this.tried.add(entry.clientId);
				await this.attempt(entry);
			}
		} finally {
			this.flushing = false;
		}
	}

	private nextUntried(): OutboxEntry | undefined {
		return [...this.entries.values()].find(
			({ clientId, attempts }) =>
				!this.tried.has(clientId) && attempts < this.maxAttempts,
		);
	}

	private async attempt({ clientId, attempts }: OutboxEntry): Promise<void> {
		this.update(clientId, { state: "inflight", attempts: attempts + 1 });
		const entry = this.entries.get(clientId);
		if (!entry) return;
		try {
			await this.send(entry);
			if (this.entries.get(clientId)?.state === "inflight") {
				this.update(clientId, { state: "queued", lastError: null });
			}
		} catch (error) {
			this.update(clientId, {
				state: "failed",
				lastError: error instanceof Error ? error.message : String(error),
			});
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
			this.tried.delete(clientId);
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
