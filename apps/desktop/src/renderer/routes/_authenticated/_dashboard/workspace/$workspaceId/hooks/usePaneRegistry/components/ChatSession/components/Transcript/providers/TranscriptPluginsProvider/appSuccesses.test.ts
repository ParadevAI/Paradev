import { expect, test } from "bun:test";
import {
	reconnectApp,
	storySnapshot,
} from "../../components/ToolCallRow/fixtures";
import { appSuccesses, hasSuccessfulRetry } from "./appSuccesses";

test("only completed calls contribute their start times to their own app", () => {
	const stripe = {
		...reconnectApp,
		status: "completed" as const,
		rawOutput: undefined,
		startedAtMs: 1,
		completedAtMs: 5,
	};
	const { items } = storySnapshot([
		stripe,
		{ ...stripe, id: "faster", startedAtMs: 2, completedAtMs: 4 },
		{ ...reconnectApp, id: "failed", completedAtMs: 6 },
		{ ...reconnectApp, id: "retry", status: "running", startedAtMs: 7 },
		{
			...stripe,
			id: "other-app",
			startedAtMs: 7,
			mcpServer: { name: "codex_apps", tool: "posthog.list_projects" },
			completedAtMs: 8,
		},
	]);
	expect(appSuccesses(items)).toEqual(
		new Map([
			["stripe", 2],
			["posthog", 7],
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

const failure = { ...reconnectApp, startedAtMs: 1000, completedAtMs: 1100 };

test("a retry can start and finish on the failure's completion tick", () => {
	expect(hasSuccessfulRetry(failure, 1100)).toBe(true);
});

test("a call already running when authentication failed is not a retry", () => {
	const { items } = storySnapshot([
		failure,
		{
			...failure,
			id: "parallel",
			status: "completed",
			rawOutput: undefined,
			startedAtMs: 1050,
			completedAtMs: 1200,
		},
	]);
	expect(hasSuccessfulRetry(failure, appSuccesses(items).get("stripe"))).toBe(
		false,
	);
});

test("an earlier call cannot resolve a failure with the same completion time", () => {
	expect(hasSuccessfulRetry(failure, 900)).toBe(false);
	expect(hasSuccessfulRetry({ ...failure, startedAtMs: 1100 }, 1100)).toBe(
		false,
	);
});
