import type { RealtimeEvent, SyncSignal } from "@superset/chats-sync";

/** A Dev made a workspace, or a Dev or chat that `chats.devWorkspaces` names is gone. */
const CHANGES = new Set<RealtimeEvent["type"]>([
	"dev_workspaces.changed",
	"dev.deleted",
	"group.deleted",
]);

/** Whether to load `chats.devWorkspaces` again: one of its changes, or a bootstrap, before which one may have been missed. */
export const changesDevWorkspaces = (signal: SyncSignal) =>
	signal.type === "bootstrapped" ||
	(signal.type === "event" && CHANGES.has(signal.event.type));
