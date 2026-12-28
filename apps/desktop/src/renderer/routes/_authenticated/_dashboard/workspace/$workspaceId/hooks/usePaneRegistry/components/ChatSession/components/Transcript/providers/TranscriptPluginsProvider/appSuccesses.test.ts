import { expect, test } from "bun:test";
import {
	reconnectApp,
	storySnapshot,
} from "../../components/ToolCallRow/fixtures";
import { appSuccesses } from "./appSuccesses";

test("only a completed call counts toward the last success for its own app", () => {
	const stripe = {
		...reconnectApp,
		status: "completed" as const,
		rawOutput: undefined,
		startedAtMs: 1,
		completedAtMs: 5,
	};
	const { items } = storySnapshot([
		stripe,
		{ ...stripe, id: "earlier", startedAtMs: 2, completedAtMs: 4 },
		{ ...reconnectApp, id: "failed", completedAtMs: 6 },
		{ ...reconnectApp, id: "retry", status: "running", startedAtMs: 7 },
		{
			...stripe,
			id: "other-app",
			mcpServer: { name: "codex_apps", tool: "posthog.list_projects" },
			completedAtMs: 8,
		},
	]);
	expect(appSuccesses(items)).toEqual(
		new Map([
			["stripe", 5],
			["posthog", 8],
		]),
	);
});

test("a retry can start after the completion clock tick recorded by ACP", () => {
	const { items } = storySnapshot([
		{
			...reconnectApp,
			status: "completed",
			rawOutput: undefined,
			startedAtMs: 3,
			completedAtMs: 1,
		},
	]);
	expect(appSuccesses(items).get("stripe")).toBe(3);
});
