import type { ChatTransport } from "@superset/chat/client";
import {
	CONTINUE_PROMPT,
	deriveTimeline,
	type SessionSnapshot,
	sessionSelections,
	unansweredMessage,
} from "@superset/chat/core";
import {
	isUsageLimitMessage,
	sessionFailureKind,
	type Turn,
	type TurnFailureKind,
	type UserContent,
} from "@superset/chat/protocol";

function failureKind(turn: Turn): TurnFailureKind | undefined {
	if (turn.status !== "failed" && turn.status !== "interrupted") return;
	const error = turn.error;
	if (turn.status === "interrupted" && error?.kind !== "host_stopped") return;
	const kind = sessionFailureKind(error) ?? error?.kind ?? "unknown";
	if (kind !== "unknown") return kind;
	const message = error?.message.trim() ?? "";
	if (/^authentication required\.?$/i.test(message)) return "auth";
	return isUsageLimitMessage(message) ? "usage_limit" : "unknown";
}

export function latestFailure(snapshot: SessionSnapshot) {
	const { session, turns } = snapshot;
	if (
		session?.status !== "idle" ||
		session.usageLimit ||
		session.queuePaused ||
		snapshot.pendingReset
	)
		return;
	let latest: Turn | undefined;
	for (const turn of turns.values()) {
		if (!latest || turn.startedAtMs >= latest.startedAtMs) latest = turn;
	}
	if (!latest) return;
	const kind = failureKind(latest);
	if (kind) return { kind, turn: latest };
}

export function loginCommand(
	harness: string,
	command?: string,
): string | undefined {
	if (command && /\p{Cc}/u.test(command)) return;
	switch (harness) {
		case "codex-acp":
		case "codex": {
			const login = command ?? "codex login";
			if (/^(?:CODEX_HOME='(?:[^']|'\\'')*' )?codex login$/.test(login))
				return `${login} --device-auth`;
			return;
		}
		case "claude-acp":
		case "claude-code": {
			const login = command ?? "claude auth login";
			if (
				/^(?:CLAUDE_CONFIG_DIR='(?:[^']|'\\'')*' )?claude auth login$/.test(
					login,
				)
			)
				return login;
			return;
		}
		case "opencode-acp":
			return "opencode auth login";
		case "agy-acp":
			return "agy acp --login";
	}
}

export function recoveryPrompt(
	snapshot: SessionSnapshot,
	turnId: string,
): UserContent[] {
	const last = deriveTimeline(snapshot).at(-1);
	const prompt =
		last?.turnId === turnId ? unansweredMessage(last)?.content : undefined;
	return prompt?.some(
		(part) => part.type === "attachment" || (!part.hidden && part.text.trim()),
	)
		? prompt
		: [{ type: "text", text: CONTINUE_PROMPT }];
}

export async function restartAgent({
	transport,
	sessionId,
	workspaceId,
	commandId,
	snapshot,
}: {
	transport: Pick<
		ChatTransport,
		"getSession" | "closeSession" | "createSession"
	>;
	sessionId: string;
	workspaceId: string;
	commandId: string;
	snapshot: SessionSnapshot;
}): Promise<string | null> {
	const { live, session, cursor } = await transport.getSession({ sessionId });
	if (
		!live ||
		session?.status !== "idle" ||
		session.scopeId !== workspaceId ||
		session.queuedCount ||
		!cursor ||
		cursor.epoch !== snapshot.cursor?.epoch ||
		cursor.seq !== snapshot.cursor.seq
	)
		return null;
	const { harness, harnessSessionId, agentConfigId } = session;
	await transport.closeSession({ sessionId });
	const created = await transport.createSession({
		commandId,
		workspaceId,
		harness,
		agentConfigId: agentConfigId ?? undefined,
		...sessionSelections(snapshot.session),
		...(harnessSessionId
			? { resume: { harnessSessionId, replacesSessionId: sessionId } }
			: {}),
	});
	return created.sessionId;
}
