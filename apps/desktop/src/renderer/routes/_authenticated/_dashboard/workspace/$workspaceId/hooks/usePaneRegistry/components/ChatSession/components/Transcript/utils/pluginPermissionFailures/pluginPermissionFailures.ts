import type { SessionSnapshot } from "@superset/chat/core";
import type { ToolCall } from "@superset/chat/protocol";
import {
	type MissingPermission,
	readMissingPermission,
} from "@superset/shared/plugins/missing-permission";
import { mcpToolOf } from "../mcpToolOf";

export interface PluginPermissionFailure extends MissingPermission {
	/** The MCP server the agent called: the plugin comes from here, never from the result's text. */
	server: string;
	/** When the first of these calls failed. */
	failedAt: number;
	/** An earlier login in this chat failed the same way, so signing in again did not help. */
	refused: boolean;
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

function sameNeed(a: readonly string[], b: readonly string[]): boolean {
	if (a.length === 0 || b.length === 0) return true;
	return a.some((scope) => b.includes(scope));
}

/**
 * The missing permissions to show, by the top-level item to show them under: one for each login
 * in a turn, however many calls it failed.
 */
export function pluginPermissionFailures(
	items: Items,
): ReadonlyMap<string, readonly PluginPermissionFailure[]> {
	const byTurn = new Map<string, PluginPermissionFailure>();
	const shown = new Map<string, PluginPermissionFailure[]>();
	for (const { item, turnId } of items.values()) {
		if (item.kind !== "tool_call") continue;
		const call = item as ToolCall;
		const tool = call.status === "running" ? null : mcpToolOf(call);
		const missing = tool && missingPermissionOf(call);
		if (!missing) continue;

		const key = [
			turnId,
			tool.server,
			missing.connectionId,
			missing.grantedAt,
		].join("|");
		const failedAt = call.completedAtMs ?? call.startedAtMs;
		const same = byTurn.get(key);
		if (same) {
			same.scopes = [...new Set([...same.scopes, ...missing.scopes])];
			same.failedAt = Math.min(same.failedAt, failedAt);
			continue;
		}
		const failure = {
			...missing,
			server: tool.server,
			failedAt,
			refused: false,
		};
		byTurn.set(key, failure);
		const id = topLevelId(items, call);
		shown.set(id, [...(shown.get(id) ?? []), failure]);
	}
	// Last, because calls stay in the order they started, not the order they failed.
	const failures = [...byTurn.values()];
	for (const failure of failures) {
		failure.refused = failures.some(
			(other) =>
				other.connectionId === failure.connectionId &&
				(other.grantedAt ?? 0) < (failure.grantedAt ?? 0) &&
				sameNeed(other.scopes, failure.scopes),
		);
	}
	return shown;
}
