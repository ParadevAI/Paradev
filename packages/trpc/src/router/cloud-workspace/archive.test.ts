import { expect, test } from "bun:test";
import { stub } from "../../../test/stub";
import * as chatMoves from "../chat-move/utils/failChatMovesTo";
import * as activity from "./activity";
import { archiveCloudWorkspace } from "./archive";
import * as reap from "./reap";
import * as transition from "./transition";

let moved:
	| Parameters<typeof transition.transitionCloudWorkspace>[0]
	| undefined;
stub(transition, {
	transitionCloudWorkspace: async (
		args: Parameters<typeof transition.transitionCloudWorkspace>[0],
	) => {
		moved = args;
		return true;
	},
});
stub(reap, { queueReap: async () => {} });
stub(activity, { recordCloudWorkspaceActivity: async () => {} });
stub(chatMoves, { failChatMovesTo: async () => {} });

test("an archived workspace is stored with status archived and its archive time, which rule 1's archived wait selects on", async () => {
	expect(
		await archiveCloudWorkspace(
			{
				id: "ws_1",
				organizationId: "org_1",
				status: "asleep",
				provider: "vercel",
				providerSandboxId: "ws-box",
				sandboxSessionId: null,
			},
			{ kind: "system" },
			"user",
		),
	).toBe(true);
	expect(moved).toMatchObject({
		to: "archived",
		set: { sandboxUrl: null, deletedAt: expect.any(Date) },
	});
});
