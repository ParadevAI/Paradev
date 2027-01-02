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
	/** `duplicate`: the host has this prompt under another client id, so no echo confirms the entry. */
	send: (
		entry: OutboxEntry,
	) => Promise<void> | Promise<{ duplicate?: boolean }>;
	canSend?: () => boolean;
	mintId?: () => string;
	maxAttempts?: number;
	/** A prompt is now the outbox's to send. */
	onHeld?: (entry: OutboxEntry) => void;
	/**
	 * The outbox has no more to send the prompt: the host took it, or it left
	 * the outbox first. Each held prompt is released once.
	 */
	onReleased?: (entry: OutboxEntry) => void;
};

export class Outbox {
	private entries = new Map<string, OutboxEntry>();
	private listeners = new Set<() => void>();
	private accepted = new Set<string>();
	private abandoned = new Map<string, (entries: OutboxEntry[]) => void>();
	private held = new Set<string>();
	private flushing = false;
	private flushAgain = false;
	private drained: Promise<void> = Promise.resolve();
	private readonly send: OutboxOptions["send"];
	private readonly canSend: () => boolean;
	private readonly mintId: () => string;
	private readonly maxAttempts: number;
	private readonly onHeld: OutboxOptions["onHeld"];
	private readonly onReleased: OutboxOptions["onReleased"];

	constructor(options: OutboxOptions) {
		this.send = options.send;
		this.canSend = options.canSend ?? (() => true);
		this.mintId = options.mintId ?? (() => crypto.randomUUID());
		this.maxAttempts = options.maxAttempts ?? 5;
		this.onHeld = options.onHeld;
		this.onReleased = options.onReleased;
	}

	/**
	 * `clientId` keeps a prompt's row key from before it was sent, so its bubble stays in place.
	 * `commandId` is the id of an earlier try by another sender, so the host takes the prompt once.
	 */
	enqueue(
		content: UserContent[],
		steer?: PromptSteer,
		clientId?: string,
		commandId?: string,
	): OutboxEntry {
		const entry: OutboxEntry = {
			commandId: commandId ?? this.mintId(),
			clientId:
				clientId && !this.entries.has(clientId) ? clientId : this.mintId(),
			content,
			...(steer ? { steer } : {}),
			state: "queued",
			attempts: 0,
			lastError: null,
		};
		this.entries.set(entry.clientId, entry);
		this.held.add(entry.clientId);
		this.onHeld?.(entry);
		this.notify();
		return entry;
	}

	/** One prompt is in flight at a time, so the host takes prompts in the order they were queued. */
	flush(): Promise<void> {
		if (this.flushing) {
			this.flushAgain = true;
			// A call from inside a send runs before `drained` is set.
			return Promise.resolve().then(() => this.drained);
		}
		this.flushing = true;
		this.drained = this.drain();
		return this.drained;
	}

	private async drain(): Promise<void> {
		const taken = new Set<string>();
		try {
			do {
				this.flushAgain = false;
				await this.sendWaiting(taken);
			} while (this.flushAgain);
		} finally {
			this.flushing = false;
		}
	}

	private async sendWaiting(taken: Set<string>): Promise<void> {
		for (const clientId of [...this.entries.keys()]) {
			if (!this.canSend()) break;
			const entry = this.entries.get(clientId);
			if (!entry || entry.state === "inflight" || taken.has(clientId)) continue;
			if (entry.attempts >= this.maxAttempts) continue;
			this.update(entry.clientId, {
				state: "inflight",
				attempts: entry.attempts + 1,
			});
			try {
				const result = await this.send(
					this.entries.get(entry.clientId) ?? entry,
				);
				this.abandoned.delete(entry.clientId);
				taken.add(entry.clientId);
				if (result?.duplicate) {
					this.remove(entry.clientId);
					continue;
				}
				const current = this.entries.get(entry.clientId);
				if (current) this.accepted.add(entry.clientId);
				this.release(current ?? entry);
				if (current && current.state === "inflight") {
					this.update(entry.clientId, { state: "queued", lastError: null });
				}
			} catch (error) {
				this.update(entry.clientId, {
					state: "failed",
					lastError: error instanceof Error ? error.message : String(error),
				});
				const report = this.abandoned.get(entry.clientId);
				const failed = this.entries.get(entry.clientId);
				this.abandoned.delete(entry.clientId);
				if (report && failed?.commandId === entry.commandId) {
					report([failed]);
					this.discard(entry.clientId);
				}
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

	/**
	 * The owner stops sending. Takes out and reports the entries the host has
	 * not taken, then reports each of those in flight if its send fails.
	 */
	abandon(report: (entries: OutboxEntry[]) => void): void {
		const unsent: OutboxEntry[] = [];
		for (const entry of this.entries.values()) {
			if (this.accepted.has(entry.clientId)) continue;
			if (entry.state === "inflight")
				this.abandoned.set(entry.clientId, report);
			else unsent.push(entry);
		}
		if (unsent.length === 0) return;
		report(unsent);
		for (const entry of unsent) this.remove(entry.clientId);
	}

	snapshot(): OutboxEntry[] {
		return [...this.entries.values()];
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private remove(clientId: string): boolean {
		const entry = this.entries.get(clientId);
		if (!entry) return false;
		this.accepted.delete(clientId);
		this.abandoned.delete(clientId);
		this.entries.delete(clientId);
		this.release(entry);
		this.notify();
		return true;
	}

	private release(entry: OutboxEntry): void {
		if (this.held.delete(entry.clientId)) this.onReleased?.(entry);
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
