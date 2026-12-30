import { describe, expect, test } from "bun:test";
import type { HostClient, ToolContext } from "../../context";
import { agentsWait } from "../agents/wait";
import { sessionsCreate } from "./create";
import { sessionsList } from "./list";
import { pendingRequestsText } from "./pending-requests";
import { sessionsRespond } from "./respond";
import { sessionsSend } from "./send";

const WORKSPACE_ID = "00000000-0000-4000-8000-000000000001";

function contextWith(
	sessions: Record<string, (input: Record<string, unknown>) => unknown>,
	calls: Array<[string, unknown]> = [],
): ToolContext {
	const procedure =
		(path: string) => async (input: Record<string, unknown>) => {
			calls.push([path, input]);
			const handler = sessions[path];
			if (!handler) throw new Error(`No procedure found on path "${path}"`);
			return handler(input);
		};
	const host = {
		sessions: Object.fromEntries(
			[
				"create",
				"list",
				"get",
				"read",
				"send",
				"respond",
				"close",
				"resume",
			].map((name) => [
				name,
				{
					query: procedure(`sessions.${name}`),
					mutate: procedure(`sessions.${name}`),
				},
			]),
		),
		agents: { modes: { query: procedure("agents.modes") } },
		terminalAgents: {
			listByWorkspace: { query: procedure("terminalAgents.listByWorkspace") },
		},
		panes: { newTab: { mutate: procedure("panes.newTab") } },
	} as unknown as HostClient;
	return {
		organizationId: "org-1",
		api: {} as ToolContext["api"],
		workspaceHost: async () => host,
		host: async () => host,
	};
}

describe("sessions operations", () => {
	test("send resumes a stopped chat and sends to the session it resumed into", async () => {
		const calls: Array<[string, unknown]> = [];
		const ctx = contextWith(
			{
				"sessions.resume": () => ({
					sessionId: "chat-resumed",
					label: "claude",
				}),
				"sessions.send": () => ({
					itemId: "item-1",
					queued: false,
					steered: false,
				}),
			},
			calls,
		);
		const input = sessionsSend.input.parse({
			workspaceId: WORKSPACE_ID,
			sessionId: "chat-stopped",
			prompt: "Continue",
		});
		const output = await sessionsSend.run(input, ctx);
		expect(output).toEqual({
			itemId: "item-1",
			queued: false,
			steered: false,
			sessionId: "chat-resumed",
		});
		expect(calls.at(-1)?.[1]).toMatchObject({ sessionId: "chat-resumed" });
		expect(sessionsSend.summary?.(output, input)).toContain(
			"resumed chat-stopped as chat-resumed",
		);
	});

	test("send passes the mode to the host and reports a steer", async () => {
		const calls: Array<[string, unknown]> = [];
		const ctx = contextWith(
			{
				"sessions.resume": () => ({ sessionId: "chat-1", label: "claude" }),
				"sessions.send": () => ({
					itemId: "item-1",
					queued: false,
					steered: true,
				}),
			},
			calls,
		);
		const input = sessionsSend.input.parse({
			workspaceId: WORKSPACE_ID,
			sessionId: "chat-1",
			prompt: "Change course",
			mode: "steer",
		});
		const output = await sessionsSend.run(input, ctx);
		expect(calls.at(-1)?.[1]).toMatchObject({
			mode: "steer",
			handleRequests: true,
		});
		expect(sessionsSend.summary?.(output, input)).toContain("Steered");
	});

	test("send rejects a whitespace-only prompt before calling the host", async () => {
		const calls: Array<[string, unknown]> = [];
		const input = sessionsSend.input.parse({
			workspaceId: WORKSPACE_ID,
			sessionId: "chat-1",
			prompt: "  ",
		});
		await expect(
			sessionsSend.run(input, contextWith({}, calls)),
		).rejects.toThrow(/Missing prompt/);
		expect(calls).toEqual([]);
	});

	test("create reports whether a desktop tab opened", async () => {
		const ctx = contextWith({
			"sessions.create": () => ({
				kind: "chat",
				sessionId: "chat-new",
				terminalId: "term-1",
				label: "claude",
			}),
		});
		const output = await sessionsCreate.run(
			sessionsCreate.input.parse({
				workspaceId: WORKSPACE_ID,
				agent: "claude",
			}),
			ctx,
		);
		expect(output).toMatchObject({
			sessionId: "chat-new",
			openedInDesktop: false,
		});
	});

	test("create refuses a mode its agent does not list, and starts it on a host that cannot list modes", async () => {
		const start = (handlers: Parameters<typeof contextWith>[0]) => {
			const calls: Array<[string, unknown]> = [];
			const run = sessionsCreate.run(
				sessionsCreate.input.parse({
					workspaceId: WORKSPACE_ID,
					agent: "claude",
					mode: "yolo",
				}),
				contextWith(
					{ "sessions.create": () => ({ sessionId: "chat-new" }), ...handlers },
					calls,
				),
			);
			return { run, calls };
		};
		const modes = [{ id: "default" }, { id: "plan" }];
		const refused = start({
			"agents.modes": () => [{ label: "Claude", surface: "chat", modes }],
		});
		await expect(refused.run).rejects.toMatchObject({
			message: 'Unknown mode "yolo" for Claude',
			hint: "Choose one of: default, plan",
		});
		expect(refused.calls.map(([path]) => path)).toEqual(["agents.modes"]);
		expect(await start({}).run).toMatchObject({ sessionId: "chat-new" });
	});

	test("an old host without sessions procedures asks for a host-service update", async () => {
		await expect(
			sessionsList.run(
				sessionsList.input.parse({ workspaceId: WORKSPACE_ID }),
				contextWith({}),
			),
		).rejects.toThrow(/update host-service/i);
	});

	describe("answering a blocked chat", () => {
		const chat = { workspaceId: WORKSPACE_ID, sessionId: "chat-1" };
		const request = { id: "request-1", title: "Run a command" };
		const respond = (answer: Record<string, unknown>, ctx: ToolContext) =>
			sessionsRespond.run(
				sessionsRespond.input.parse({ ...chat, ...answer }),
				ctx,
			);
		const blockedAgent = {
			"terminalAgents.listByWorkspace": () => [
				{
					terminalId: "term-1",
					chatSessionId: "chat-1",
					lastEventType: "PermissionRequest",
				},
			],
		};
		const wait = (
			sessions: Parameters<typeof contextWith>[0],
			until: "settled" | "idle" = "settled",
		) =>
			agentsWait.run(
				{ ...agentsWait.input.parse({ ...chat, until }), timeoutSeconds: 0 },
				contextWith({ ...blockedAgent, ...sessions }),
			);

		test.each<[Record<string, unknown>, unknown]>([
			[{ decision: "allow" }, { type: "accept" }],
			[{ decision: "allow_session" }, { type: "accept_for_session" }],
			[{ option: "Allow" }, { type: "option", option: "Allow" }],
			[{ answer: ["Red"] }, { type: "answer", answer: ["Red"] }],
			[{ fields: { a: "Red" } }, { type: "form", values: { a: "Red" } }],
		])("respond sends %j to the host", async (given, answer) => {
			const calls: Array<[string, unknown]> = [];
			await respond(
				given,
				contextWith({ "sessions.respond": () => ({ ok: true }) }, calls),
			);
			expect(calls).toMatchObject([["sessions.respond", { answer }]]);
		});

		test("a request whose options have no kind is answered by option, not by allow or decline", () => {
			const text = pendingRequestsText(
				[
					{
						id: "request-1",
						kind: "permission",
						status: "pending",
						blocking: true,
						title: "Run a command",
						detail: [],
						options: [
							{ id: "a", label: "Allow" },
							{ id: "b", label: "Deny" },
						],
						fields: [],
						requestedAtMs: 1,
					},
				],
				chat,
			);
			expect(text).toEndWith("--request request-1 --option OPTION_ID");
			expect(text).not.toContain("--allow");
		});

		test("respond needs exactly one answer", async () => {
			const ctx = contextWith({});
			await expect(respond({}, ctx)).rejects.toThrow(/Missing an answer/);
			await expect(
				respond({ decision: "allow", option: "Allow" }, ctx),
			).rejects.toThrow(/More than one answer/);
		});

		test("a stale request fails with its code and what is pending now", async () => {
			await expect(
				respond(
					{ decision: "allow", requestId: "request-0" },
					contextWith({
						"sessions.respond": () => ({
							ok: false,
							code: "request_stale",
							message: "Request request-0 is stale",
							requestId: "request-0",
							pendingRequests: [request],
						}),
					}),
				),
			).rejects.toMatchObject({
				message: "Request request-0 is stale (request_stale)",
				hint: "Pending now: request-1",
				data: {
					error: { code: "request_stale", requestId: "request-0" },
					pendingRequests: [request],
				},
			});
		});

		test("respond on a host without the procedure asks for an update", async () => {
			await expect(
				respond({ decision: "allow" }, contextWith({})),
			).rejects.toThrow(
				/too old for `paradev sessions respond` — update host-service/,
			);
		});

		test("wait returns what a blocked chat asks", async () => {
			expect(
				await wait({ "sessions.get": () => ({ pendingRequests: [request] }) }),
			).toMatchObject({ state: "blocked", pendingRequests: [request] });
		});

		test("wait on an old host still returns, and says that the request is unknown", async () => {
			const output = await wait({ "sessions.get": () => ({}) });
			expect(output).not.toHaveProperty("pendingRequests");
			expect(
				agentsWait.summary?.(output, agentsWait.input.parse(chat)),
			).toContain("update host-service to answer from here");
		});

		test("a wait that times out on a blocked chat names the request, not terminals read", async () => {
			await expect(
				wait(
					{ "sessions.get": () => ({ pendingRequests: [request] }) },
					"idle",
				),
			).rejects.toMatchObject({
				hint: expect.stringMatching(/request-1.*sessions respond/),
			});
		});

		test("send reports the question that its prompt answered", async () => {
			const input = sessionsSend.input.parse({ ...chat, prompt: "Red" });
			const output = await sessionsSend.run(
				input,
				contextWith({
					"sessions.resume": () => ({ sessionId: "chat-1" }),
					"sessions.send": () => ({
						itemId: "request-1",
						queued: false,
						steered: false,
						answered: {
							requestId: "request-1",
							title: "Which colour?",
							answer: "Red",
						},
					}),
				}),
			);
			expect(sessionsSend.summary?.(output, input)).toBe(
				'Answered the pending question in session chat-1: "Which colour?" -> Red',
			);
		});
	});
});
