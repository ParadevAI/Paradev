import { describe, expect, test } from "bun:test";
import { CONTINUE_PROMPT } from "@superset/chat/core";
import type { ToolCall, UserMessage } from "@superset/chat/protocol";
import { missingPermissionMarker } from "@superset/shared/plugins/missing-permission";
import { pluginPermissionFailures } from "./pluginPermissionFailures";

const FIRST_LOGIN = 1_000;
const SECOND_LOGIN = 2_000;

function failedCall(
	id: string,
	grantedAt: number | null,
	scopes: string[],
	{
		failedAt = 5,
		...overrides
	}: Partial<ToolCall> & { failedAt?: number } = {},
): ToolCall {
	const marker = missingPermissionMarker({
		connectionId: "conn-acme",
		grantedAt,
		failedAt,
		scopes,
	});
	return {
		id,
		kind: "tool_call",
		startedAtMs: 1,
		completedAtMs: 900_000,
		title: id,
		toolKind: "other",
		toolName: "mcp__autumn__createPlan",
		status: "failed",
		content: [{ type: "text", text: `Lacks access. ${marker}\n\nFailed` }],
		...overrides,
	};
}

const itemsOf = (...calls: [turnId: string, call: ToolCall | UserMessage][]) =>
	new Map(calls.map(([turnId, item]) => [item.id, { item, turnId }]));

const failuresOf = (
	...calls: [turnId: string, call: ToolCall | UserMessage][]
) =>
	pluginPermissionFailures({
		items: itemsOf(...calls),
		turns: new Map(),
	});

describe("pluginPermissionFailures", () => {
	test("shows one failure for a login in a turn, with every permission it lacked", () => {
		const failures = failuresOf(
			["t1", failedCall("a", null, ["migrations:read"])],
			["t1", failedCall("b", null, ["plans:write"])],
		);
		expect([...failures.keys()]).toEqual(["a"]);
		expect(failures.get("a")).toEqual([
			{
				server: "autumn",
				connectionId: "conn-acme",
				grantedAt: null,
				failedAt: 5,
				scopes: ["migrations:read", "plans:write"],
				refused: false,
				recovered: false,
				resumed: false,
			},
		]);
	});

	test("counts from the first of a login's calls to fail, not the first to start", () => {
		const scopes = ["plans:write"];
		const failures = failuresOf(
			["t1", failedCall("slow", FIRST_LOGIN, scopes, { failedAt: 300 })],
			["t1", failedCall("quick", FIRST_LOGIN, scopes, { failedAt: 100 })],
		);
		expect(failures.get("slow")?.[0]?.failedAt).toBe(100);
	});

	test("a failure's time is the API's, as its login's is, whatever the host's clock says", () => {
		const failures = failuresOf([
			"t1",
			failedCall("a", FIRST_LOGIN, [], {
				failedAt: FIRST_LOGIN + 60_000,
				completedAtMs: FIRST_LOGIN + 660_000,
			}),
		]);
		expect(failures.get("a")?.[0]?.failedAt).toBe(FIRST_LOGIN + 60_000);
	});

	test("a new login that lacks the same permission was refused it", () => {
		const failures = failuresOf(
			["t1", failedCall("a", FIRST_LOGIN, ["plans:write"])],
			["t2", failedCall("b", SECOND_LOGIN, ["plans:write"])],
			["t2", failedCall("c", FIRST_LOGIN, ["plans:write"])],
		);
		expect(failures.get("a")?.[0]?.refused).toBe(false);
		expect(failures.get("b")?.[0]?.refused).toBe(true);
		expect(failures.get("c")?.[0]?.refused).toBe(false);
	});

	test("a call that started first but ran under the new login was refused it too", () => {
		const failures = failuresOf(
			["t1", failedCall("waited", SECOND_LOGIN, ["plans:write"])],
			["t1", failedCall("ran", FIRST_LOGIN, ["plans:write"])],
		);
		expect(failures.get("waited")?.[0]?.refused).toBe(true);
		expect(failures.get("ran")?.[0]?.refused).toBe(false);
	});

	test("a failure that names no permission still counts as refused beside one that does", () => {
		const failures = failuresOf(
			["t1", failedCall("old", FIRST_LOGIN, ["plans:read"])],
			["t2", failedCall("unnamed", SECOND_LOGIN, [])],
			["t2", failedCall("named", SECOND_LOGIN, ["plans:write"])],
		);
		expect(failures.get("unnamed")?.[0]?.refused).toBe(true);
	});

	test("a failure is recovered once every tool that failed has worked after it", () => {
		const CREATE = "mcp__autumn__createPlan";
		const DELETE = "mcp__autumn__deletePlan";
		const failed = (id: string, toolName: string, completedAtMs: number) =>
			failedCall(id, FIRST_LOGIN, ["plans:write"], { toolName, completedAtMs });
		const worked = (
			id: string,
			toolName: string,
			completedAtMs: number,
		): ToolCall => ({
			...failed(id, toolName, completedAtMs),
			status: "completed",
			content: [{ type: "text", text: "Done" }],
		});
		const recovered = (...calls: ToolCall[]) =>
			failuresOf(...calls.map((call): [string, ToolCall] => ["t1", call]))
				.get("a")
				?.map((failure) => failure.recovered);
		const recoveredLater = failuresOf(
			["t1", failed("a", CREATE, 100)],
			["t2", worked("b", CREATE, 200)],
		).get("a");
		const failure = failed("a", CREATE, 100);

		expect(recovered(failure)).toEqual([false]);
		expect(
			recovered(failure, worked("b", "mcp__autumn__listPlans", 200)),
		).toEqual([false]);
		expect(recovered(failure, worked("b", CREATE, 200))).toEqual([true]);
		expect(recovered(failure, worked("b", CREATE, 50))).toEqual([false]);
		expect(recoveredLater?.[0]?.recovered).toBe(true);
		expect(
			recovered(failure, worked("b", CREATE, 200), failed("c", CREATE, 300)),
		).toEqual([false]);
		expect(
			recovered(failure, failed("b", DELETE, 150), worked("c", CREATE, 200)),
		).toEqual([false]);
	});

	test("a chat resumes once a tool that failed was called again after it", () => {
		const CREATE = "mcp__autumn__createPlan";
		const call = (
			id: string,
			completedAtMs: number,
			overrides: Partial<ToolCall> = {},
		) =>
			failedCall(id, FIRST_LOGIN, ["plans:write"], {
				toolName: CREATE,
				startedAtMs: completedAtMs - 10,
				completedAtMs,
				...overrides,
			});
		const resumed = (...calls: [string, ToolCall][]) =>
			failuresOf(...calls).get("a")?.[0]?.resumed;

		expect(resumed(["t1", call("a", 100)])).toBe(false);
		expect(resumed(["t1", call("a", 100)], ["t1", call("b", 150)])).toBe(false);
		expect(
			resumed(
				["t1", call("a", 100)],
				["t2", call("b", 200, { toolName: "mcp__autumn__listPlans" })],
			),
		).toBe(false);
		expect(
			resumed(
				["t1", call("a", 100)],
				[
					"t2",
					failedCall("b", SECOND_LOGIN, ["plans:write"], {
						startedAtMs: 190,
						completedAtMs: 200,
					}),
				],
			),
		).toBe(true);
		expect(
			resumed(
				["t1", call("a", 100)],
				[
					"t2",
					call("b", 200, { content: [{ type: "text", text: "Timed out" }] }),
				],
			),
		).toBe(true);
		const timedOut = {
			content: [{ type: "text" as const, text: "Timed out" }],
		};
		expect(
			resumed(
				["t1", call("a", 100)],
				["t1", call("b", 300, { startedAtMs: 50, ...timedOut })],
			),
		).toBe(false);
		expect(
			resumed(
				["t1", call("a", 100)],
				[
					"t2",
					call("b", 0, {
						startedAtMs: 150,
						completedAtMs: undefined,
						status: "running",
						content: [],
					}),
				],
			),
		).toBe(true);
	});

	test("a retry before the last failure on the card does not resume it", () => {
		const first = failedCall("a", FIRST_LOGIN, [], { completedAtMs: 100 });
		const second = failedCall("b", FIRST_LOGIN, [], {
			toolName: "mcp__autumn__deletePlan",
			completedAtMs: 300,
		});
		const retry = (startedAtMs: number) =>
			failuresOf(
				["t1", first],
				["t1", second],
				[
					"t1",
					{
						...first,
						id: "retry",
						startedAtMs,
						completedAtMs: startedAtMs + 10,
						content: [],
						status: "completed",
					},
				],
			).get("a")?.[0]?.resumed;
		expect(retry(150)).toBe(false);
		expect(retry(350)).toBe(true);
	});

	test("a sent Continue consumes the card even if the agent does not retry the tool", () => {
		const message: UserMessage = {
			kind: "user_message",
			id: "continue",
			startedAtMs: 200,
			content: [{ type: "text", text: CONTINUE_PROMPT }],
		};
		const resumed = (overrides: Partial<UserMessage>) =>
			failuresOf(
				["t1", failedCall("a", FIRST_LOGIN, [], { completedAtMs: 100 })],
				["t2", { ...message, ...overrides }],
			).get("a")?.[0]?.resumed;
		expect(resumed({})).toBe(true);
		expect(resumed({ clientId: "legacy-client" })).toBe(true);
		expect(resumed({ startedAtMs: 50 })).toBe(false);
		expect(resumed({ queued: true })).toBe(false);
		expect(resumed({ discarded: true })).toBe(false);
		expect(
			resumed({
				content: [
					{ type: "text", text: "Run the tests", continuation: "resume" },
				],
			}),
		).toBe(false);
		expect(
			resumed({ content: [{ type: "text", text: "What happened?" }] }),
		).toBe(false);
	});

	test("a Continue queued before the failure resumes it when the next turn starts", () => {
		const failure = failedCall("a", FIRST_LOGIN, [], { completedAtMs: 200 });
		const message: UserMessage = {
			id: "continue",
			kind: "user_message",
			startedAtMs: 150,
			content: [{ type: "text", text: CONTINUE_PROMPT }],
		};
		const failures = pluginPermissionFailures({
			items: itemsOf(["t1", failure], ["t2", message]),
			turns: new Map([
				["t2", { id: "t2", status: "running", startedAtMs: 250 }],
			]),
		});
		expect(failures.get("a")?.[0]?.resumed).toBe(true);
	});

	test("carrying a failed turn across a restart does not redeliver its Continue", () => {
		const failure = failedCall("a", FIRST_LOGIN, [], {
			startedAtMs: 150,
			completedAtMs: 200,
		});
		const message: UserMessage = {
			id: "continue",
			kind: "user_message",
			startedAtMs: 100,
			content: [{ type: "text", text: CONTINUE_PROMPT }],
		};
		const failures = pluginPermissionFailures({
			items: itemsOf(["t1", message], ["t1", failure]),
			turns: new Map([
				[
					"t1",
					{ id: "t1", status: "failed", startedAtMs: 300, completedAtMs: 300 },
				],
			]),
		});
		expect(failures.get("a")?.[0]?.resumed).toBe(false);
	});

	test("reads the JSON text a Codex chat keeps of a result", () => {
		const claude = failedCall("a", null, ["plans:write"]);
		const failures = failuresOf([
			"t1",
			{
				...claude,
				toolName: "autumn/createPlan",
				mcpServer: { name: "autumn", tool: "createPlan" },
				content: [
					{ type: "text", text: JSON.stringify({ content: claude.content }) },
				],
			},
		]);
		expect(failures.get("a")?.[0]).toMatchObject({
			server: "autumn",
			scopes: ["plans:write"],
		});
	});

	test("shows a subagent's failure under the call the reader sees", () => {
		const failures = failuresOf(
			["t1", failedCall("task", null, [], { toolName: "Task", content: [] })],
			["t1", failedCall("a", null, [], { parentItemId: "task" })],
		);
		expect([...failures.keys()]).toEqual(["task"]);
	});

	test("ignores the same words from a tool that is not a plugin's", () => {
		expect(
			failuresOf(["t1", failedCall("a", null, [], { toolName: "Bash" })]).size,
		).toBe(0);
	});
});
