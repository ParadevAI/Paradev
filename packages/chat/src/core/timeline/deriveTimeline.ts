import type { Turn } from "../../protocol/envelope";
import type {
	ApprovalRequest,
	Item,
	ToolCall,
	UserMessage,
} from "../../protocol/items";
import { isKnownItem } from "../../protocol/items";
import { claudeBookkeeping } from "../bookkeeping/claude";
import type { SessionSnapshot, StoredItem } from "../reducer/reducer";
import { parseAgentReply } from "../replyMetadata/parseAgentReply";
import { isSignedOutReply } from "../signedOutReply/signedOutReply";
import { sameMessage } from "../transcript/transcript";
import { type UserStop, userStopOf, userStopReply } from "../userStop/userStop";

export type TimelineEntry =
	| { kind: "item"; item: Item }
	| { kind: "tool_run"; items: ToolCall[] }
	| { kind: "user_stop"; item: UserMessage; stop: UserStop };

export type TurnGroup = {
	turn: Turn | null;
	turnId: string;
	entries: TimelineEntry[];
};

export function unansweredMessage(group?: TurnGroup): UserMessage | undefined {
	let prompt: UserMessage | undefined;
	for (const entry of group?.entries ?? []) {
		if (entry.kind !== "item") return undefined;
		if (entry.item.kind === "user_message") prompt = entry.item as UserMessage;
		else if (entry.item.kind !== "notice") return undefined;
	}
	return prompt;
}

function byStartThenId(a: Item, b: Item): number {
	if (a.startedAtMs !== b.startedAtMs) return a.startedAtMs - b.startedAtMs;
	return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function isToolCall(item: Item): item is ToolCall {
	return item.kind === "tool_call";
}

/** The agent reports a command it was stopped in as failed. */
function stoppedCall(call: ToolCall): ToolCall {
	return call.status === "failed" ? { ...call, status: "canceled" } : call;
}

/** A replay opens a turn at the stop note, so the calls it stopped end the turn before. */
function stopTrailingCalls(entries: TimelineEntry[]): void {
	for (let index = entries.length - 1; index >= 0; index--) {
		const entry = entries[index];
		if (entry?.kind === "tool_run") {
			entries[index] = {
				kind: "tool_run",
				items: entry.items.map(stoppedCall),
			};
		} else if (entry?.kind === "item" && isToolCall(entry.item)) {
			entries[index] = { kind: "item", item: stoppedCall(entry.item) };
		} else {
			return;
		}
	}
}

function isStopReply(item: Item, harness: string | undefined): boolean {
	return (
		harness !== undefined &&
		claudeBookkeeping.harnesses.includes(harness) &&
		item.kind === "agent_message" &&
		userStopReply((item as { text?: string }).text ?? "")
	);
}

const projectedReplies = new WeakMap<
	Item,
	{ harness: string | undefined; open: boolean; item: Item }
>();

function timelineItem(
	item: Item,
	harness: string | undefined,
	running: boolean,
): Item | null {
	if (!isKnownItem(item) || item.kind !== "agent_message") return item;
	if (typeof item.text !== "string") return { ...item, text: "" };
	const open = running && item.completedAtMs === undefined;
	const cached = projectedReplies.get(item);
	if (cached && cached.harness === harness && cached.open === open)
		return cached.item;
	const reply = parseAgentReply(item.text, harness, open);
	if (reply.text === item.text) return item;
	if (!open && !reply.text.trim() && !item.attachments?.length) return null;
	const projected = { ...item, text: reply.text };
	projectedReplies.set(item, { harness, open, item: projected });
	return projected;
}

export function collapseWorkLog(
	items: readonly Item[],
	harness?: string,
	running = false,
): TimelineEntry[] {
	const entries: TimelineEntry[] = [];
	let run: ToolCall[] = [];

	const flush = () => {
		if (run.length === 0) return;
		if (run.length === 1)
			entries.push({ kind: "item", item: run[0] as ToolCall });
		else entries.push({ kind: "tool_run", items: run });
		run = [];
	};

	for (const source of items) {
		const item = timelineItem(source, harness, running);
		if (!item) continue;
		if (isToolCall(item)) {
			run.push(item);
			continue;
		}
		const stop = userStopOf(item, harness);
		if (stop) run = run.map(stoppedCall);
		flush();
		if (isStopReply(item, harness) || isSignedOutReply(item, harness)) continue;
		entries.push(
			stop
				? { kind: "user_stop", item: item as UserMessage, stop }
				: { kind: "item", item },
		);
	}
	flush();
	return entries;
}

export type DeriveTimelineOptions = {
	nestChildItems?: boolean;
	/** `SessionState.harness`. A stop marker counts only in the harness that writes it. */
	harness?: string;
};

export function deriveTimeline(
	snapshot: Pick<SessionSnapshot, "items" | "turns">,
	options?: DeriveTimelineOptions,
): TurnGroup[] {
	const itemsByTurn = new Map<string, Item[]>();
	for (const stored of snapshot.items.values() as Iterable<StoredItem>) {
		if (isQueuedPrompt(stored.item) || isDiscardedPrompt(stored.item)) continue;
		if (
			options?.nestChildItems &&
			stored.item.parentItemId &&
			snapshot.items.has(stored.item.parentItemId) &&
			!isPendingApproval(stored.item)
		)
			continue;
		const bucket = itemsByTurn.get(stored.turnId);
		if (bucket) bucket.push(stored.item);
		else itemsByTurn.set(stored.turnId, [stored.item]);
	}

	const groups: TurnGroup[] = [];
	for (const [turnId, items] of itemsByTurn) {
		items.sort(byStartThenId);
		const turn = snapshot.turns.get(turnId) ?? null;
		groups.push({
			turn,
			turnId,
			entries: collapseWorkLog(
				items,
				options?.harness,
				turn?.status === "running",
			),
		});
	}

	for (const [turnId, turn] of snapshot.turns) {
		if (turn.status === "running" && !itemsByTurn.has(turnId))
			groups.push({ turn, turnId, entries: [] });
	}

	groups.sort((a, b) => {
		const aStart = a.turn?.startedAtMs ?? firstItemStart(a);
		const bStart = b.turn?.startedAtMs ?? firstItemStart(b);
		if (aStart !== bStart) return aStart - bStart;
		return a.turnId < b.turnId ? -1 : a.turnId > b.turnId ? 1 : 0;
	});
	for (const [index, group] of groups.entries()) {
		if (groups[index + 1]?.entries[0]?.kind === "user_stop") {
			stopTrailingCalls(group.entries);
		}
	}
	return withoutRetriedPrompts(groups);
}

/**
 * A prompt that a signed-out agent never ran, sent again after the sign-in,
 * shows once. Claude Code keeps each attempt in its history, and a replay
 * brings them back as messages with no `clientId` and no sign of the failure.
 */
function withoutRetriedPrompts(groups: TurnGroup[]): TurnGroup[] {
	const kept: TurnGroup[] = [];
	let next: UserMessage | undefined;
	for (const group of [...groups].reverse()) {
		const signedOut = group.turn?.error?.kind === "auth";
		const entries: TimelineEntry[] = [];
		for (const entry of [...group.entries].reverse()) {
			const item = entry.kind === "item" ? entry.item : undefined;
			if (item?.kind === "user_message") {
				const message = item as UserMessage;
				const neverRan = signedOut || !message.clientId;
				if (next && neverRan && sameMessage(message, next)) continue;
				next = message;
			} else if (!signedOut || item?.kind !== "notice") {
				next = undefined;
			}
			entries.push(entry);
		}
		if (entries.length === group.entries.length) kept.push(group);
		else if (entries.some((entry) => !isNotice(entry)))
			kept.push({ ...group, entries: entries.reverse() });
	}
	return kept.reverse();
}

function isNotice(entry: TimelineEntry): boolean {
	return entry.kind === "item" && entry.item.kind === "notice";
}

function firstItemStart(group: TurnGroup): number {
	const first = group.entries[0];
	if (!first) return Number.MAX_SAFE_INTEGER;
	return first.kind === "tool_run"
		? (first.items[0]?.startedAtMs ?? Number.MAX_SAFE_INTEGER)
		: first.item.startedAtMs;
}

export function deriveChildrenByParent(
	snapshot: Pick<SessionSnapshot, "items" | "session">,
	previous?: ReadonlyMap<string, readonly Item[]>,
): ReadonlyMap<string, readonly Item[]> {
	const grouped = new Map<string, Item[]>();
	for (const stored of snapshot.items.values() as Iterable<StoredItem>) {
		const parentItemId = stored.item.parentItemId;
		if (!parentItemId || !snapshot.items.has(parentItemId)) continue;
		if (isQueuedPrompt(stored.item) || isDiscardedPrompt(stored.item)) continue;
		const item = timelineItem(
			stored.item,
			snapshot.session?.harness,
			snapshot.session?.status === "running",
		);
		if (!item) continue;
		const bucket = grouped.get(parentItemId);
		if (bucket) bucket.push(item);
		else grouped.set(parentItemId, [item]);
	}
	const result = new Map<string, readonly Item[]>();
	for (const [parentItemId, children] of grouped) {
		children.sort(byStartThenId);
		const prior = previous?.get(parentItemId);
		result.set(
			parentItemId,
			prior &&
				prior.length === children.length &&
				prior.every((item, index) => item === children[index])
				? prior
				: children,
		);
	}
	return result;
}

export function derivePendingApprovals(
	snapshot: Pick<SessionSnapshot, "items">,
): ApprovalRequest[] {
	const pending: ApprovalRequest[] = [];
	for (const { item } of snapshot.items.values())
		if (isPendingApproval(item)) pending.push(item);
	pending.sort(
		(a, b) =>
			Number(isBlockingApproval(b)) - Number(isBlockingApproval(a)) ||
			byStartThenId(a, b),
	);
	return pending;
}

export function isBlockingApproval(approval: ApprovalRequest): boolean {
	return approval.form?.nonBlocking !== true;
}

/** The main agent's turn waits to run a tool. A question or a plan takes a typed reply instead. */
export function awaitsToolApproval(
	approvals: readonly ApprovalRequest[],
	runningTurnId: string | null,
): boolean {
	return (
		runningTurnId !== null &&
		approvals.some(
			(approval) => !approval.parentItemId && approval.runsTool === true,
		)
	);
}

export function isPendingApproval(
	item: Item,
): item is ApprovalRequest & { status: "pending" } {
	return (
		item.kind === "approval_request" &&
		(item as ApprovalRequest).status === "pending"
	);
}

export type InputState = "requested" | "waiting";

/** Whether the turn is blocked on the user, or asked something and works on. */
export function pendingInput(group: TurnGroup): InputState | undefined {
	let state: InputState | undefined;
	for (const entry of group.entries) {
		if (entry.kind !== "item" || !isPendingApproval(entry.item)) continue;
		if (isBlockingApproval(entry.item)) return "waiting";
		state = "requested";
	}
	return state;
}

/** How many of a turn's tool calls have finished, so far. */
export function settledToolCalls(group: TurnGroup | undefined): number {
	let settled = 0;
	for (const entry of group?.entries ?? []) {
		const tools =
			entry.kind === "tool_run"
				? entry.items
				: isToolCall(entry.item)
					? [entry.item]
					: [];
		settled += tools.filter((tool) => tool.status !== "running").length;
	}
	return settled;
}

function isQueuedPrompt(item: Item): item is UserMessage {
	return item.kind === "user_message" && (item as UserMessage).queued === true;
}

function isDiscardedPrompt(item: Item): boolean {
	return (
		item.kind === "user_message" && (item as UserMessage).discarded === true
	);
}

export function deriveQueuedPrompts(
	snapshot: Pick<SessionSnapshot, "items">,
): UserMessage[] {
	const queued: UserMessage[] = [];
	for (const stored of snapshot.items.values()) {
		if (isQueuedPrompt(stored.item)) queued.push(stored.item);
	}
	return queued;
}
