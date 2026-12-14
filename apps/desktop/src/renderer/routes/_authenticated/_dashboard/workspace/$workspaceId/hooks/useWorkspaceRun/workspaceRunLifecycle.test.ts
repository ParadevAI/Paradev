import { expect, test } from "bun:test";
import type { WorkspaceRunTerminalState } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal";
import {
	applyWorkspaceRunLifecycleEvent,
	isNewBootRun,
} from "./workspaceRunLifecycle";

test("applies completion events to a run registered before session creation", () => {
	const terminalId = "terminal-id";
	const states: Record<string, WorkspaceRunTerminalState> = {
		[terminalId]: {
			terminalId,
			workspaceId: "workspace-id",
			state: "running",
			command: "true",
			definitionSource: "project-config",
			startedAt: 1,
			stopRequestedAt: 2,
		},
	};

	applyWorkspaceRunLifecycleEvent(states, {
		terminalId,
		eventType: "command-finished",
		occurredAt: 3,
	});

	expect(states[terminalId]).toMatchObject({
		state: "stopped-by-user",
		stoppedAt: 3,
	});
});

test("a wake's run in a stopped run's terminal is a new run; a later command is not", () => {
	const stopped: WorkspaceRunTerminalState = {
		terminalId: "terminal-id",
		workspaceId: "workspace-id",
		state: "stopped-by-user",
		command: "bun dev",
		definitionSource: "project-config",
		startedAt: 1,
		stoppedAt: 10,
		bootId: "boot-1",
	};
	expect(isNewBootRun(undefined, "boot-1")).toBe(true);
	expect(isNewBootRun(stopped, "boot-2")).toBe(true);
	expect(isNewBootRun(stopped, "boot-1")).toBe(false);
	expect(isNewBootRun(stopped, null)).toBe(false);
	expect(isNewBootRun({ ...stopped, state: "running" }, "boot-2")).toBe(false);
	expect(isNewBootRun({ ...stopped, bootId: undefined }, "boot-2")).toBe(false);
});
