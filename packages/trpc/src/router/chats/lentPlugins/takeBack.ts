import { db, dbWs } from "@superset/db/client";
import { chatsAgentPlugins, chatsAgents, users } from "@superset/db/schema";
import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import { and, eq } from "drizzle-orm";
import { pauseTriggersOf } from "../devAutomations/utils/personLeft";
import { publishAutomationsChanged } from "../devAutomations/utils/publishAutomationsChanged";
import { publishChats } from "../publish";
import { messageView, toUser } from "../views";
import { pluginState } from "./lentPlugins";

export const publishPluginsChanged = (groupId: string) =>
	publishChats(chatsGroupChannel(groupId), {
		type: "dev_plugins.changed",
		groupId,
	});

/** Ends a member's turn-on of an app, and pauses the Dev's triggers that listened on that member's account. */
export async function takeBack(lent: {
	agentId: string;
	groupId: string;
	app: string;
	userId: string;
}): Promise<void> {
	const notes = await dbWs.transaction(async (tx) => {
		const [ended] = await tx
			.delete(chatsAgentPlugins)
			.where(
				and(
					eq(chatsAgentPlugins.agentId, lent.agentId),
					eq(chatsAgentPlugins.app, lent.app),
					eq(chatsAgentPlugins.userId, lent.userId),
				),
			)
			.returning({ app: chatsAgentPlugins.app });
		if (!ended) return null;
		const [person] = await tx
			.select({ id: users.id, name: users.name, email: users.email })
			.from(users)
			.where(eq(users.id, lent.userId));
		return person
			? pauseTriggersOf(
					tx,
					lent.groupId,
					{ id: person.id, name: toUser(person).displayName },
					{ agentId: lent.agentId, app: lent.app },
				)
			: [];
	});
	if (!notes) return;
	for (const note of notes) {
		publishChats(chatsGroupChannel(lent.groupId), {
			type: "message.created",
			message: await messageView(note),
			task: null,
		});
	}
	if (notes.length > 0) publishAutomationsChanged(lent.groupId);
	publishPluginsChanged(lent.groupId);
}

/**
 * After people disconnected or removed plugins: ends what they had turned on for groups' Devs with them, so that
 * connecting the plugin again does not quietly share it again. The call never fails the disconnect: `appCaller`
 * refuses a plugin that is gone in any case.
 */
export async function takeBackLostPlugins(who: {
	organizationId?: string;
	userId?: string;
}): Promise<void> {
	try {
		const rows = await db
			.select({
				agentId: chatsAgentPlugins.agentId,
				groupId: chatsAgentPlugins.groupId,
				app: chatsAgentPlugins.app,
				userId: chatsAgentPlugins.userId,
				organizationId: chatsAgents.organizationId,
			})
			.from(chatsAgentPlugins)
			.innerJoin(chatsAgents, eq(chatsAgents.id, chatsAgentPlugins.agentId))
			.where(
				and(
					who.organizationId
						? eq(chatsAgents.organizationId, who.organizationId)
						: undefined,
					who.userId ? eq(chatsAgentPlugins.userId, who.userId) : undefined,
				),
			);
		for (const row of rows) {
			const { state } = await pluginState(
				row.userId,
				row.organizationId,
				row.app,
			);
			if (state === "off") await takeBack(row);
		}
	} catch (error) {
		console.error("[chats] lost plugins were not taken back:", error);
	}
}
