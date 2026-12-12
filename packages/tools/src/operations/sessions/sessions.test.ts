import { describe, expect, test } from "bun:test";
import type { HostClient, ToolContext } from "../../context";
import { sessionsCreate } from "./create";
import { sessionsList } from "./list";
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
			["create", "list", "read", "send", "close", "resume"].map((name) => [
				name,
				{
					query: procedure(`sessions.${name}`),
					mutate: procedure(`sessions.${name}`),
				},
			]),
		),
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
		expect(calls.at(-1)?.[1]).toMatchObject({ mode: "steer" });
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

	test("an old host without sessions procedures asks for a host-service update", async () => {
		await expect(
			sessionsList.run(
				sessionsList.input.parse({ workspaceId: WORKSPACE_ID }),
				contextWith({}),
			),
		).rejects.toThrow(/update host-service/i);
	});
});
