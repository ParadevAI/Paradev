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

interface Lender {
	organizationId?: string;
	userId?: string;
}

/** Never fails the call it follows: `appCaller` checks each use again in any case. */
async function takeBackWhere(
	{ organizationId, userId }: Lender,
	isOver: (lent: {
		userId: string;
		organizationId: string;
		app: string;
		connectionIds: string[];
	}) => Promise<boolean>,
): Promise<void> {
	try {
		const rows = await db
			.select({
				agentId: chatsAgentPlugins.agentId,
				groupId: chatsAgentPlugins.groupId,
				app: chatsAgentPlugins.app,
				userId: chatsAgentPlugins.userId,
				connectionIds: chatsAgentPlugins.connectionIds,
				organizationId: chatsAgents.organizationId,
			})
			.from(chatsAgentPlugins)
			.innerJoin(chatsAgents, eq(chatsAgents.id, chatsAgentPlugins.agentId))
			.where(
				and(
					organizationId
						? eq(chatsAgents.organizationId, organizationId)
						: undefined,
					userId ? eq(chatsAgentPlugins.userId, userId) : undefined,
				),
			);
		for (const row of rows) if (await isOver(row)) await takeBack(row);
	} catch (error) {
		console.error("[chats] shared plugins were not taken back:", error);
	}
}

/**
 * After people disconnected or removed plugins: ends what they had turned on for groups' Devs with them, so that
 * connecting the plugin again does not quietly share it again. `connector`: the one just disconnected; its plugins end
 * without a live connection, while another app's expired sign-in stays turned on.
 */
export const takeBackLostPlugins = ({
	connector,
	...who
}: Lender & { connector?: string }): Promise<void> =>
	takeBackWhere(who, async ({ userId, organizationId, app, connectionIds }) => {
		const plugin = await pluginState(
			userId,
			organizationId,
			app,
			connectionIds,
		);
		return (
			plugin.state === "off" ||
			(plugin.state === "expired" && plugin.connector === connector)
		);
	});

/** After a person left an organization: ends all they had turned on for its groups' Devs. */
export const takeBackAllOf = (person: Required<Lender>): Promise<void> =>
	takeBackWhere(person, async () => true);
