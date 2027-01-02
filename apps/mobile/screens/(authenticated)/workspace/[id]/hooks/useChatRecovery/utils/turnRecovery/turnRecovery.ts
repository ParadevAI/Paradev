import type { ChatTransport, SessionClient } from "@superset/chat/client";
import {
	continuePrompt,
	deriveTimeline,
	type SessionSnapshot,
	sessionSelections,
	unansweredMessage,
} from "@superset/chat/core";
import {
	isDurableEnvelope,
	isUsageLimitMessage,
	sessionFailureKind,
	type Turn,
	type TurnFailureKind,
	type UserContent,
} from "@superset/chat/protocol";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";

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

export function latestTurn({ turns }: SessionSnapshot) {
	let latest: Turn | undefined;
	for (const turn of turns.values()) {
		if (!latest || turn.startedAtMs >= latest.startedAtMs) latest = turn;
	}
	return latest;
}

export function latestFailure(snapshot: SessionSnapshot, dismissed?: string) {
	const { session } = snapshot;
	if (
		!session ||
		session.usageLimit ||
		session.queuePaused ||
		snapshot.pendingReset
	)
		return;
	const latest = latestTurn(snapshot);
	if (!latest || latest.id === dismissed) return;
	const kind = failureKind(latest);
	if (
		session.status === "dead"
			? kind !== "crashed" && kind !== "session_lost"
			: session.status !== "idle"
	)
		return;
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
		case "grok-acp": {
			const login = command?.replace(/ --device-auth$/, "") ?? "grok login";
			if (/^(?:GROK_HOME='(?:[^']|'\\'')*' )?grok login$/.test(login))
				return `${login} --device-auth`;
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
	const harness = snapshot.session?.harness;
	const last = deriveTimeline(snapshot, { harness }).at(-1);
	const prompt =
		last?.turnId === turnId ? unansweredMessage(last)?.content : undefined;
	return prompt?.some(
		(part) => part.type === "attachment" || (!part.hidden && part.text.trim()),
	)
		? prompt
		: continuePrompt();
}

type RecoveryTransport = Pick<
	ChatTransport,
	"getSession" | "recoverTurn" | "createSession" | "prompt"
>;
type StartupClient = Pick<SessionClient, "subscribe">;

async function waitForStartup(
	client: StartupClient,
	since: NonNullable<SessionSnapshot["cursor"]>,
	timeoutMs: number,
) {
	let deadline: ReturnType<typeof setTimeout> | undefined;
	let stream: ReturnType<StartupClient["subscribe"]> | undefined;
	try {
		return await new Promise<boolean>((resolve) => {
			deadline = setTimeout(() => resolve(false), timeoutMs);
			stream = client.subscribe({
				since,
				onEnvelope(frame) {
					if (
						isDurableEnvelope(frame) &&
						frame.event.type === "session" &&
						frame.event.session.status !== "starting"
					)
						resolve(true);
				},
				onReset: () => resolve(false),
				onStatusChange(status) {
					if (status === "closed") resolve(false);
				},
			});
		});
	} finally {
		clearTimeout(deadline);
		stream?.close();
	}
}

export async function restartAgent({
	transport,
	clientFor,
	startupTimeoutMs = 120_000,
	onRejected,
	sessionId,
	workspaceId,
	commandId,
	content,
	snapshot,
}: {
	transport: RecoveryTransport;
	clientFor: (id: string) => StartupClient;
	startupTimeoutMs?: number;
	onRejected?: () => void;
	sessionId: string;
	workspaceId: string;
	commandId: string;
	content: UserContent[];
	snapshot: SessionSnapshot;
}): Promise<string | null> {
	if (!snapshot.cursor) return null;
	try {
		const recovered = await transport.recoverTurn({
			commandId,
			content,
			sessionId,
			workspaceId,
			cursor: snapshot.cursor,
		});
		if (!recovered) onRejected?.();
		return recovered;
	} catch (error) {
		if (!isMissingProcedureError(error)) throw error;
	}
	const unchanged = async () => {
		const { live, session, cursor } = await transport.getSession({ sessionId });
		if (
			!live ||
			!session ||
			(session.status !== "idle" && session.status !== "dead") ||
			session.status !== snapshot.session?.status ||
			session.scopeId !== workspaceId ||
			session.queuedCount ||
			!cursor ||
			cursor.epoch !== snapshot.cursor?.epoch ||
			cursor.seq !== snapshot.cursor.seq
		)
			return null;
		return session;
	};
	const session = await unchanged();
	if (!session) return null;
	const { harness, harnessSessionId, agentConfigId } = session;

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
	const next = { sessionId: created.sessionId };
	let state = await transport.getSession(next);
	if (state.live && state.session?.status === "starting" && state.cursor) {
		if (
			!(await waitForStartup(
				clientFor(next.sessionId),
				state.cursor,
				startupTimeoutMs,
			))
		)
			return null;
		state = await transport.getSession(next);
	}
	const replacement = state.session;
	if (!state.live || replacement?.status === "dead") onRejected?.();
	if (
		!state.live ||
		replacement?.status !== "idle" ||
		replacement.epoch !== created.epoch ||
		replacement.scopeId !== workspaceId ||
		replacement.harness !== harness ||
		replacement.agentConfigId !== agentConfigId ||
		replacement.queuedCount ||
		(harnessSessionId && replacement.harnessSessionId !== harnessSessionId)
	)
		return null;
	if (
		(!harnessSessionId || next.sessionId === sessionId) &&
		!(await unchanged())
	)
		return null;
	await transport.prompt({
		commandId,
		sessionId: next.sessionId,
		clientId: commandId,
		content,
	});
	return next.sessionId;
}
