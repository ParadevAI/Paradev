import { expect, test } from "bun:test";
import type { RealtimeEvent } from "@superset/chats-sync";
import { changesDevWorkspaces } from "./changesDevWorkspaces";

const heard = (event: RealtimeEvent) =>
	changesDevWorkspaces({ type: "event", event, at: 0 });

test("the Devs' workspaces load again when one is made, or its Dev or chat goes, and after a bootstrap", () => {
	expect(heard({ type: "dev_workspaces.changed" })).toBe(true);
	expect(heard({ type: "dev.deleted", devId: "d" })).toBe(true);
	expect(
		heard({ type: "group.deleted", groupId: "g", title: "", deletedBy: "u" }),
	).toBe(true);
	expect(
		changesDevWorkspaces({ type: "bootstrapped", devs: [], requestedAt: 0 }),
	).toBe(true);
});

test("a chat's everyday events don't load them again", () => {
	expect(
		heard({ type: "typing", groupId: "g", userId: "u", typing: true }),
	).toBe(false);
	expect(heard({ type: "message.deleted", groupId: "g", messageId: "m" })).toBe(
		false,
	);
});
