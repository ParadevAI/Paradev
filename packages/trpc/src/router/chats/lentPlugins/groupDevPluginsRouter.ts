import { db, dbWs } from "@superset/db/client";
import { chatsAgentPlugins, chatsAgents } from "@superset/db/schema";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { and, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { roleIn } from "../../automation/devTarget";
import { chatsProcedure } from "../utils/chatsProcedure";
import {
	appLabel,
	type LentPlugin,
	lentPlugins,
	pluginState,
} from "./lentPlugins";
import { publishPluginsChanged, takeBack } from "./takeBack";

const appInput = z.object({
	devId: z.string().uuid(),
	/** `paradev`, or the name of one of the caller's plugins. */
	app: z.string().min(1).max(100),
});

const view = ({ agentId, app, userId, userName }: LentPlugin) => ({
	devId: agentId,
	app,
	userId,
	userName,
});

const inUse = (lent: LentPlugin) =>
	new TRPCError({
		code: "CONFLICT",
		message: `${lent.userName}'s ${appLabel(lent.app)} is already in use here`,
	});

/** A group's Dev, for a member of its group; a person's own Dev has its settings in `updateDev`. */
async function groupsDev(userId: string, devId: string) {
	const [dev] = await db
		.select({
			groupId: chatsAgents.groupId,
			organizationId: chatsAgents.organizationId,
		})
		.from(chatsAgents)
		.where(and(eq(chatsAgents.id, devId), isNotNull(chatsAgents.groupId)));
	const groupId = dev?.groupId;
	const role = groupId ? await roleIn(userId, groupId) : null;
	if (!dev || !groupId || !role) {
		throw new TRPCError({ code: "NOT_FOUND", message: "Dev not found" });
	}
	return { ...dev, groupId, isGroupOwner: role === "owner" };
}

async function assertReady(
	userId: string,
	organizationId: string,
	app: string,
) {
	const { state } = await pluginState(userId, organizationId, app);
	if (state === "ready") return;
	throw new TRPCError({
		code: "PRECONDITION_FAILED",
		message: `${appLabel(app)} isn't connected for you: connect it in Plugins first`,
	});
}

/**
 * What a group's own and added Devs may use: a member turns on one of their own plugins, or their own Paradev, and the
 * Dev then acts with that member's access for everyone in the group.
 */
export const groupDevPluginsRouter = {
	list: chatsProcedure
		.input(z.object({ groupId: z.string().uuid() }))
		.query(async ({ ctx, input }) => {
			if (!(await roleIn(ctx.session.user.id, input.groupId))) {
				throw new TRPCError({ code: "NOT_FOUND", message: "Group not found" });
			}
			const devs = await db
				.select({ id: chatsAgents.id })
				.from(chatsAgents)
				.where(eq(chatsAgents.groupId, input.groupId));
			return (await lentPlugins(devs.map((dev) => dev.id))).map(view);
		}),

	/** Always the caller's own access: nobody turns on another person's. */
	turnOn: chatsProcedure
		.input(appInput)
		.mutation(async ({ ctx, input: { devId, app } }) => {
			const userId = ctx.session.user.id;
			const dev = await groupsDev(userId, devId);
			await assertReady(userId, dev.organizationId, app);
			const ofApp = and(
				eq(chatsAgentPlugins.agentId, devId),
				eq(chatsAgentPlugins.app, app),
			);
			const [stored] = await db
				.select({ userId: chatsAgentPlugins.userId })
				.from(chatsAgentPlugins)
				.where(ofApp);
			const [current] = await lentPlugins([devId], app);
			if (current) {
				if (current.userId !== userId) throw inUse(current);
				return view(current);
			}
			await dbWs.transaction(async (tx) => {
				// Stored, but it no longer counts: its member left the organization or lost the plugin.
				if (stored) {
					await tx
						.delete(chatsAgentPlugins)
						.where(and(ofApp, eq(chatsAgentPlugins.userId, stored.userId)));
				}
				await tx
					.insert(chatsAgentPlugins)
					.values({ agentId: devId, app, groupId: dev.groupId, userId })
					.onConflictDoNothing();
			});
			const [lent] = await lentPlugins([devId], app);
			if (!lent) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
			if (lent.userId !== userId) throw inUse(lent);
			publishPluginsChanged(dev.groupId);
			return view(lent);
		}),

	/** By the member whose access it is, or the group's owner. */
	turnOff: chatsProcedure
		.input(appInput)
		.mutation(async ({ ctx, input: { devId, app } }) => {
			const userId = ctx.session.user.id;
			const dev = await groupsDev(userId, devId);
			const [stored] = await db
				.select()
				.from(chatsAgentPlugins)
				.where(
					and(
						eq(chatsAgentPlugins.agentId, devId),
						eq(chatsAgentPlugins.app, app),
					),
				);
			if (stored && stored.userId !== userId && !dev.isGroupOwner) {
				throw new TRPCError({
					code: "FORBIDDEN",
					message:
						"Only the member whose plugin it is or the group's owner can turn it off",
				});
			}
			if (stored) await takeBack(stored);
			return { devId, app };
		}),
} satisfies TRPCRouterRecord;
