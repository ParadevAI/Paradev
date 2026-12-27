import type { BackgroundTask } from "@superset/chat/protocol";

export const NOW = new Date("2026-12-04T20:00:00.000Z").getTime();

export const LONG_NAME =
	"Review every settings page for layout problems at narrow widths and list them";
export const UNBROKEN_NAME =
	"bun-run-test-packages-chat-ui-src-components-PromptInput-PromptInput-test-tsx";

export const task = (
	id: string,
	overrides: Partial<BackgroundTask> = {},
): BackgroundTask => ({
	id,
	kind: "subagent",
	name: "Explore",
	canStop: true,
	startedAtMs: NOW - 3 * 60_000,
	...overrides,
});

export const SUBAGENTS: BackgroundTask[] = [
	task("sub-1", { name: "Explore", detail: "Reading packages/chat/src" }),
	task("sub-2", {
		name: "Plan",
		detail: "Writing the plan",
		startedAtMs: NOW - 45_000,
	}),
];

export const SHELLS: BackgroundTask[] = [
	task("shell-1", {
		kind: "process",
		name: "bun run dev",
		canBackground: true,
		startedAtMs: NOW - 20 * 60_000,
	}),
];

export const MANY_TASKS: BackgroundTask[] = Array.from(
	{ length: 14 },
	(_, index) =>
		task(`many-${index}`, {
			kind: index % 3 === 0 ? "process" : "subagent",
			name: index % 2 ? LONG_NAME : UNBROKEN_NAME,
			startedAtMs: NOW - (index + 1) * 60_000,
		}),
);
