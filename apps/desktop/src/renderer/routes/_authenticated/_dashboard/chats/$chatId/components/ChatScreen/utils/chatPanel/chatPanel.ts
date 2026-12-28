import type { InfoPage } from "../../../ChatDetailsPanel";

/** What is open beside the thread; one thing at a time. */
export type Panel =
	| { kind: "info"; page: InfoPage }
	| { kind: "task"; id: string }
	| { kind: "message"; id: string }
	| { kind: "workspace"; id: string }
	| { kind: "page"; slug: string };

export const initialPanel = (taskId: string | undefined): Panel | null =>
	taskId ? { kind: "task", id: taskId } : null;

export const toggledInfo = (shown: Panel | null): Panel | null =>
	shown?.kind === "info" ? null : { kind: "info", page: "home" };

export const panelAfterTask = (): Panel => ({ kind: "info", page: "tasks" });
