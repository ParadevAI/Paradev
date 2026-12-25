import { isContinuePrompt, type SessionSnapshot } from "@superset/chat/core";
import type { ToolCall, UserMessage } from "@superset/chat/protocol";
import {
	type MissingPermission,
	readMissingPermission,
} from "@superset/shared/plugins/missing-permission";
import { mcpToolOf } from "../mcpToolOf";

export interface PluginPermissionFailure extends MissingPermission {
	/** The MCP server the agent called: the plugin comes from here, never from the result's text. */
	server: string;
	/** An earlier login in this chat failed the same way, so signing in again did not help. */
	refused: boolean;
	/** Every tool that failed worked later in the chat, so the agent has nothing left to continue. */
	recovered: boolean;
	/** The chat continued or a failed tool ran again after the last failure on this card. */
	resumed: boolean;
}

type Items = SessionSnapshot["items"];

const read = new WeakMap<ToolCall, MissingPermission | null>();

function missingPermissionOf(call: ToolCall): MissingPermission | null {
	const known = read.get(call);
	if (known !== undefined) return known;
	let failure: MissingPermission | null = null;
	for (const part of call.content) {
		if (part.type === "text") failure ??= readMissingPermission(part.text);
	}
	read.set(call, failure);
	return failure;
}

function topLevelId(items: Items, call: ToolCall): string {
	const seen = new Set([call.id]);
	let id = call.id;
	let parent = call.parentItemId;
	while (parent && items.has(parent) && !seen.has(parent)) {
		seen.add(parent);
		id = parent;
		parent = items.get(parent)?.item.parentItemId;
	}
	return id;
}

/**
 * The missing permissions to show, by the top-level item to show them under: one for each login
 * in a turn, however many calls it failed.
 */
export function pluginPermissionFailures({
	items,
	turns,
}: Pick<SessionSnapshot, "items" | "turns">): ReadonlyMap<
	string,
	readonly PluginPermissionFailure[]
> {
	const byTurn = new Map<string, PluginPermissionFailure>();
	const shown = new Map<string, PluginPermissionFailure[]>();
	/** Failures with a call that named no permission, so it can be any of them. */
	const unnamed = new Set<PluginPermissionFailure>();
	/** When a tool last failed for a login and last worked in the chat, both by the host's clock. */
	const lastFailed = new Map<PluginPermissionFailure, Map<string, number>>();
	const lastWorked = new Map<string, number>();
	const lastStarted = new Map<string, number>();
	const continues = new Map<string, number>();
	const firstTool = new Map<string, number>();
	for (const { item, turnId } of items.values()) {
		if (item.kind === "user_message") {
			const message = item as UserMessage;
			if (
				!message.queued &&
				!message.discarded &&
				isContinuePrompt(message.content)
			) {
				continues.set(
					turnId,
					Math.max(continues.get(turnId) ?? 0, message.startedAtMs),
				);
			}
			continue;
		}
		if (item.kind !== "tool_call") continue;
		const call = item as ToolCall;
		firstTool.set(
			turnId,
			Math.min(firstTool.get(turnId) ?? Infinity, call.startedAtMs),
		);
		const called = mcpToolOf(call);
		const tool = call.status === "running" ? null : called;
		const missing = tool && missingPermissionOf(call);
		const endedAt = call.completedAtMs ?? call.startedAtMs;
		const serverTool = [called?.server, called?.tool].join("|");
		if (called) {
			lastStarted.set(
				serverTool,
				Math.max(lastStarted.get(serverTool) ?? 0, call.startedAtMs),
			);
		}
		if (tool && !missing && call.status === "completed") {
			lastWorked.set(
				serverTool,
				Math.max(lastWorked.get(serverTool) ?? 0, endedAt),
			);
		}
		if (!missing) continue;

		const key = [
			turnId,
			tool.server,
			missing.connectionId,
			missing.grantedAt,
		].join("|");
		const same = byTurn.get(key);
		if (same) {
			same.scopes = [...new Set([...same.scopes, ...missing.scopes])];
			same.failedAt = Math.min(same.failedAt, missing.failedAt);
			const tools = lastFailed.get(same);
			tools?.set(serverTool, Math.max(tools.get(serverTool) ?? 0, endedAt));
			if (missing.scopes.length === 0) unnamed.add(same);
			continue;
		}
		const failure = {
			...missing,
			server: tool.server,
			refused: false,
			recovered: false,
			resumed: false,
		};
		byTurn.set(key, failure);
		lastFailed.set(failure, new Map([[serverTool, endedAt]]));
		if (missing.scopes.length === 0) unnamed.add(failure);
		const id = topLevelId(items, call);
		shown.set(id, [...(shown.get(id) ?? []), failure]);
	}
	let lastContinue = 0;
	for (const [turnId, sentAt] of continues) {
		// Queued prompts keep their enqueue time. A restart can move the turn start past its own tools.
		const started = turns.get(turnId)?.startedAtMs ?? sentAt;
		lastContinue = Math.max(
			lastContinue,
			sentAt,
			Math.min(started, firstTool.get(turnId) ?? started),
		);
	}
	// Last, because calls stay in the order they started, not the order they failed.
	const failures = [...byTurn.values()];
	const sameNeed = (a: PluginPermissionFailure, b: PluginPermissionFailure) =>
		unnamed.has(a) ||
		unnamed.has(b) ||
		a.scopes.some((scope) => b.scopes.includes(scope));
	for (const failure of failures) {
		const failed = [...(lastFailed.get(failure) ?? [])];
		failure.recovered = failed.every(
			([serverTool, failedAt]) => (lastWorked.get(serverTool) ?? 0) > failedAt,
		);
		const lastFailure = failed.reduce(
			(latest, [, at]) => Math.max(latest, at),
			0,
		);
		failure.resumed =
			lastContinue > lastFailure ||
			failed.some(
				([serverTool]) => (lastStarted.get(serverTool) ?? 0) > lastFailure,
			);
		failure.refused = failures.some(
			(other) =>
				other.connectionId === failure.connectionId &&
				(other.grantedAt ?? 0) < (failure.grantedAt ?? 0) &&
				sameNeed(other, failure),
		);
	}
	return shown;
}
