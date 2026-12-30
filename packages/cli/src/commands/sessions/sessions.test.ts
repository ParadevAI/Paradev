import { afterEach, describe, expect, test } from "bun:test";
import { withLocalHostService } from "../../lib/host/test-helpers";
import createSessionCommand from "./create/command";
import listSessionsCommand from "./list/command";
import openSessionCommand from "./open/command";
import readSessionCommand from "./read/command";
import respondSessionCommand from "./respond/command";
import sendSessionCommand from "./send/command";

const WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";
const SESSION_ID = "chat-session-1";

let readInput: Record<string, unknown> | undefined;
let sendInput: Record<string, unknown> | undefined;
let respondInput: Record<string, unknown> | undefined;
let respondResult: Record<string, unknown> = {};
let sessions: Record<string, unknown>[] = [];
let procedureError: Error | null = null;

const QUESTION = {
	id: "question-1",
	kind: "question",
	status: "pending",
	blocking: true,
	title: "Which colour?",
	detail: [],
	options: [],
	fields: [
		{
			id: "colour",
			input: "single",
			options: [{ value: "Red", label: "Red" }],
		},
	],
	requestedAtMs: 1,
};
const PERMISSION = {
	...QUESTION,
	id: "permission-1",
	kind: "permission",
	title: "Run a command",
	tool: {
		name: "Bash",
		kind: "execute",
		title: "Clean",
		command: "rm -rf out",
	},
	fields: [],
	options: [{ id: "once", label: "Allow", kind: "allow_once" }],
};

withLocalHostService("org-1", {
	"workspace.list": () => [{ id: WORKSPACE_ID, name: "ws-1" }],
	"sessions.list": () => {
		if (procedureError) throw procedureError;
		return sessions;
	},
	"sessions.respond": (input) => {
		respondInput = input;
		return respondResult;
	},
	"sessions.get": (input) => ({
		session:
			input.sessionId === SESSION_ID
				? {
						sessionId: SESSION_ID,
						scopeId: WORKSPACE_ID,
						harness: "claude-code",
						harnessSessionId: "native-1",
						epoch: "epoch-1",
						status: "idle",
						title: "Fix tests",
						queuedCount: 0,
						updatedAt: 1000,
					}
				: null,
		cursor: null,
		live: input.sessionId === SESSION_ID,
	}),
	"sessions.read": (input) => {
		readInput = input;
		return { ok: true, envelopes: [], nextBefore: null };
	},
	"sessions.create": () => ({
		kind: "chat",
		sessionId: "chat-created",
		terminalId: "term-2",
		label: "claude",
	}),
	"sessions.resume": (input) => ({
		kind: "chat",
		sessionId: input.sessionId === SESSION_ID ? SESSION_ID : "chat-resumed",
		terminalId: "term-1",
		label: "claude",
	}),
	"sessions.send": (input) => {
		sendInput = input;
		return { itemId: "item-2", queued: false };
	},
});

function runCommand(
	cmd: { run: (ctx: never) => Promise<unknown> },
	options: Record<string, unknown>,
) {
	return cmd.run({
		ctx: {
			config: { organizationId: "org-1" },
			bearer: "bearer",
		},
		args: {},
		options: {
			workspace: WORKSPACE_ID,
			local: true,
			...options,
		},
		signal: new AbortController().signal,
	} as never);
}

afterEach(() => {
	readInput = undefined;
	sendInput = undefined;
	respondInput = undefined;
	sessions = [];
	procedureError = null;
});

describe("sessions commands", () => {
	test("read parses a JSON --before cursor and rejects a malformed one before calling the host", async () => {
		for (const before of ["epoch-1:3", '{"epoch":"","seq":3}', '{"seq":-1}'])
			await expect(
				runCommand(readSessionCommand, { session: SESSION_ID, before }),
			).rejects.toThrow(/Invalid --before cursor/);
		expect(readInput).toBeUndefined();

		await runCommand(readSessionCommand, {
			session: SESSION_ID,
			before: '{"epoch":"epoch-1","seq":3}',
		});
		expect(readInput?.before).toEqual({ epoch: "epoch-1", seq: 3 });
	});

	test("send rejects a whitespace-only prompt before calling the host", async () => {
		await expect(
			runCommand(sendSessionCommand, { session: SESSION_ID, prompt: "   " }),
		).rejects.toThrow(/Missing --prompt/);
		expect(sendInput).toBeUndefined();
	});

	test("send resumes a stopped chat and sends to the session it resumed into", async () => {
		const result = (await runCommand(sendSessionCommand, {
			session: "chat-stopped",
			prompt: "Continue",
		})) as { data: { sessionId: string } };
		expect(sendInput?.sessionId).toBe("chat-resumed");
		expect(result.data.sessionId).toBe("chat-resumed");
	});

	test("open prints the session deep link and rejects an unknown session", async () => {
		const result = (await runCommand(openSessionCommand, {
			session: SESSION_ID,
			print: true,
		})) as { message: string };
		expect(result.message).toBe(
			`paradev://v2-workspace/${WORKSPACE_ID}?sessionId=${SESSION_ID}`,
		);

		await expect(
			runCommand(openSessionCommand, { session: "missing-id", print: true }),
		).rejects.toThrow(/Session not found/);
	});

	test("create says when no desktop tab could be opened", async () => {
		const result = (await runCommand(createSessionCommand, {
			agent: "claude",
		})) as { data: { openedInDesktop: boolean }; message: string };
		expect(result.data.openedInDesktop).toBe(false);
		expect(result.message).toContain("No desktop tab was opened");
	});

	test("old host missing sessions procedures surfaces update host-service error", async () => {
		procedureError = new Error('No procedure found on path "sessions.list"');
		await expect(runCommand(listSessionsCommand, {})).rejects.toThrow(
			/update host-service/i,
		);
	});

	test("list shows what each chat asks and ends with the command that answers it", async () => {
		sessions = [
			{
				sessionId: SESSION_ID,
				harness: "claude-acp",
				status: "awaiting_input",
				live: true,
				title: "Fix tests",
				pendingRequests: [PERMISSION, QUESTION],
			},
		];
		const { message } = (await runCommand(listSessionsCommand, {})) as {
			message: string;
		};
		const respond = `paradev sessions respond --local --workspace ${WORKSPACE_ID} --session ${SESSION_ID}`;
		expect(message).toContain("rm -rf out");
		expect(message).toContain(`${respond} --request permission-1 --allow`);
		expect(message).toEndWith(
			`${respond} --request question-1 --answer "LABEL OR TEXT"`,
		);
	});

	test("respond answers several questions by field and repeats a field for more choices", async () => {
		respondResult = {
			ok: true,
			requestId: "question-1",
			answer: "Red",
			pendingRequests: [],
		};
		await runCommand(respondSessionCommand, {
			session: SESSION_ID,
			field: ["colour=Red", "size=Small", "size=a=b", "toString=Red"],
		});
		expect(respondInput).toMatchObject({
			sessionId: SESSION_ID,
			answer: {
				type: "form",
				values: {
					colour: "Red",
					size: ["Small", "a=b"],
					toString: "Red",
				},
			},
		});
	});

	test("respond refuses two decisions before calling the host", async () => {
		await expect(
			runCommand(respondSessionCommand, {
				session: SESSION_ID,
				allow: true,
				decline: true,
			}),
		).rejects.toThrow(/More than one answer/);
		expect(respondInput).toBeUndefined();
	});

	test("respond to an answered request fails with the code and the open requests", async () => {
		respondResult = {
			ok: false,
			code: "request_answered",
			message: "Request permission-1 was already answered: Allow.",
			requestId: "permission-1",
			pendingRequests: [QUESTION],
		};
		await expect(
			runCommand(respondSessionCommand, {
				session: SESSION_ID,
				request: "permission-1",
				allow: true,
			}),
		).rejects.toMatchObject({
			suggestion: "Pending now: question-1",
			data: {
				error: { code: "request_answered", requestId: "permission-1" },
				pendingRequests: [{ id: "question-1" }],
			},
		});
	});
});
