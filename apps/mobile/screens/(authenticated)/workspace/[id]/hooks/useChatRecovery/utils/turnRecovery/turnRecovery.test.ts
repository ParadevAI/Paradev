import { expect, test } from "bun:test";
import {
	CONTINUE_PROMPT,
	emptySnapshot,
	type SessionSnapshot,
	type StoredItem,
} from "@superset/chat/core";
import { TURN_FAILURE_KINDS, type Turn } from "@superset/chat/protocol";
import {
	latestFailure,
	loginCommand,
	recoveryPrompt,
	restartAgent,
} from "./turnRecovery";

const failed: Turn = {
	id: "turn",
	status: "failed",
	startedAtMs: 1,
	error: { message: "Authentication required" },
};

function failureKind(turn: Turn) {
	return latestFailure({
		...emptySnapshot(),
		session: { harness: "codex-acp", status: "idle" },
		turns: new Map([[turn.id, turn]]),
	})?.kind;
}

test("older hosts can ask for sign-in without an error kind", () => {
	expect(failureKind(failed)).toBe("auth");
	expect(
		failureKind({
			...failed,
			error: { kind: "unknown", message: "Authentication required" },
		}),
	).toBe("auth");
	expect(
		failureKind({
			...failed,
			error: { message: "Authentication server unreachable" },
		}),
	).toBe("unknown");
});

test("structured failures take precedence over the provider text", () => {
	for (const kind of TURN_FAILURE_KINDS) {
		if (kind === "unknown") continue;
		expect(
			failureKind({
				...failed,
				error: { kind, message: "Authentication required" },
			}),
		).toBe(kind);
	}
});

test("a user stop does not offer recovery, but a host shutdown does", () => {
	const stopped = { ...failed, status: "interrupted" as const };
	expect(failureKind(stopped)).toBeUndefined();
	expect(
		failureKind({
			...stopped,
			error: { kind: "host_stopped", message: "Shutdown" },
		}),
	).toBe("host_stopped");
});

test("Codex signs in by device code under the agent's own profile", () => {
	const login = "CODEX_HOME='/h/it'\\''s' codex login";
	expect(loginCommand("codex-acp", login)).toBe(`${login} --device-auth`);
	expect(loginCommand("codex-acp")).toBe("codex login --device-auth");
	const claude = "CLAUDE_CONFIG_DIR='/h/my work' claude auth login";
	expect(loginCommand("claude-acp", claude)).toBe(claude);
});

test("an unexpected host command only opens a shell", () => {
	expect(loginCommand("codex-acp", "codex login; echo other")).toBeUndefined();
	expect(
		loginCommand("codex-acp", "CODEX_HOME='x' echo 'y' codex login"),
	).toBeUndefined();
	expect(
		loginCommand("codex-acp", "CODEX_HOME='/tmp/\t' codex login"),
	).toBeUndefined();
	expect(loginCommand("claude-acp", "codex login")).toBeUndefined();
	expect(loginCommand("pi-acp", "custom login")).toBeUndefined();
});

const content = [
	{ type: "text" as const, text: "Check the remote" },
	{
		type: "attachment" as const,
		attachmentId: "a",
		name: "file",
		mimeType: "text/plain",
	},
];
const items = new Map<string, StoredItem>([
	[
		"u",
		{
			turnId: "turn",
			item: { kind: "user_message", id: "u", content, startedAtMs: 1 },
		},
	],
]);
const snapshot: SessionSnapshot = {
	...emptySnapshot(),
	items,
	turns: new Map([["turn", failed]]),
	session: { status: "idle", harness: "codex-acp" },
	cursor: { epoch: "e", seq: 3 },
};

test("an older failure stays historical even when history arrives out of order", () => {
	const done: Turn = { id: "new", status: "completed", startedAtMs: 2 };
	expect(
		latestFailure({
			...snapshot,
			turns: new Map([
				[done.id, done],
				[failed.id, failed],
			]),
		}),
	).toBeUndefined();
});

test("a paused queue, active limit or running agent owns recovery", () => {
	expect(latestFailure(snapshot)?.kind).toBe("auth");
	for (const state of [
		{ queuePaused: true },
		{ usageLimit: { hitAtMs: 1 } },
		{ status: "running" as const },
	]) {
		expect(
			latestFailure({
				...snapshot,
				session: { harness: "codex-acp", status: "idle", ...state },
			}),
		).toBeUndefined();
	}
});

test("an unanswered prompt retains its attachment, even with an error notice", () => {
	const copy = new Map(items);
	copy.set("notice", {
		turnId: "turn",
		item: {
			kind: "notice",
			id: "notice",
			noticeKind: "error",
			text: "Authentication required",
			startedAtMs: 2,
		},
	});
	expect(recoveryPrompt({ ...snapshot, items: copy }, "turn")).toEqual(content);
});

test("a partial response or different turn never replays the original instructions", () => {
	const copy = new Map(items);
	copy.set("reply", {
		turnId: "turn",
		item: {
			kind: "agent_message",
			id: "reply",
			text: "Working",
			startedAtMs: 2,
		},
	});
	const resume = [{ type: "text", text: CONTINUE_PROMPT }];
	expect(recoveryPrompt({ ...snapshot, items: copy }, "turn")).toEqual(resume);
	expect(recoveryPrompt(snapshot, "different")).toEqual(resume);
});

function restart(harnessSessionId: string | null, seq = 3) {
	const calls: unknown[] = [];
	const result = restartAgent({
		sessionId: "old",
		workspaceId: "workspace",
		commandId: "command",
		snapshot,
		transport: {
			getSession: async () => ({
				live: true,
				cursor: { epoch: "e", seq },
				session: {
					status: "idle",
					harness: "codex-acp",
					harnessSessionId,
					agentConfigId: "profile",
					queuedCount: 0,
					scopeId: "workspace",
					sessionId: "old",
					launchTerminalId: null,
					epoch: "e",
					title: null,
					updatedAt: 1,
					closedAt: null,
					closedByUser: false,
				},
			}),
			closeSession: async ({ sessionId }) => {
				calls.push(sessionId);
			},
			createSession: async (input) => {
				calls.push(input);
				return { sessionId: "next", epoch: "new" };
			},
		},
	});
	return { calls, result };
}

test("a sign-in failure before the native session opened starts the same configuration fresh", async () => {
	const { calls, result } = restart(null);
	expect(await result).toBe("next");
	expect(calls).toEqual([
		"old",
		{
			commandId: "command",
			workspaceId: "workspace",
			harness: "codex-acp",
			agentConfigId: "profile",
		},
	]);
});

test("an existing conversation resumes after login", async () => {
	const { calls, result } = restart("native");
	await result;
	expect(calls[1]).toMatchObject({
		resume: { harnessSessionId: "native", replacesSessionId: "old" },
	});
});

test("a chat that changed since the failure stays open", async () => {
	const { calls, result } = restart("native", 4);
	expect(await result).toBeNull();
	expect(calls).toEqual([]);
});
