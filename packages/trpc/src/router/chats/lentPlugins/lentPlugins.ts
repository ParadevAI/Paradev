import { db } from "@superset/db/client";
import {
	chatsAgentPlugins,
	chatsAgents,
	chatsGroupMembers,
	members,
	users,
} from "@superset/db/schema";
import { getPluginByName } from "@superset/shared/plugins";
import { and, asc, eq, inArray } from "drizzle-orm";
import { userConnections } from "../../../lib/connectors/lookup";
import { isSignInExpired } from "../../../lib/connectors/refresh";
import {
	AmbiguousPluginError,
	installedPlugin,
} from "../../plugins/connections";

/** The app a Dev reaches Paradev's own tools through. */
export const PARADEV_APP = "paradev";

export const titled = (plugin: string) =>
	plugin
		.split(/[-_]/)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");

export const appLabel = (app: string) =>
	app === PARADEV_APP
		? "Paradev"
		: (getPluginByName(app)?.interface.displayName ?? titled(app));

/** An app a member turned on for a group's Dev: the Dev acts there with that member's access. */
export interface LentPlugin {
	agentId: string;
	groupId: string;
	organizationId: string;
	app: string;
	/** The connector whose connection the app uses; null for one that needs none. */
	connector: string | null;
	userId: string;
	/** The accounts of that connector the member turned on; none where the app needs no connection. */
	connectionIds: string[];
	userName: string;
	state: Exclude<PluginState["state"], "off">;
}

/** `expired`: the app refused the member's connection, and nobody took it away. */
export interface PluginState {
	state: "ready" | "expired" | "off";
	connector: string | null;
	/** The person's accounts it works with, or did until their sign-in expired. */
	accounts: { id: string; isExpired: boolean }[];
}

/** Whether a person's plugin works in an organization now. `only`: with one of these accounts. */
export async function pluginState(
	userId: string,
	organizationId: string,
	app: string,
	only?: string[],
): Promise<PluginState> {
	const as = (
		state: PluginState["state"],
		connector: string | null = null,
		accounts: PluginState["accounts"] = [],
	) => ({ state, connector, accounts });
	if (app === PARADEV_APP) return as("ready");
	const plugin = await installedPlugin(userId, app).catch((error: unknown) => {
		if (error instanceof AmbiguousPluginError) return null;
		throw error;
	});
	if (!plugin) return as("off");
	if (plugin.organizationId && plugin.organizationId !== organizationId)
		return as("off");
	const { connector } = plugin;
	if (!connector) return as("ready");
	const accounts = (
		await userConnections(organizationId, connector, userId, {
			includeDisconnected: true,
		})
	)
		.filter(
			(connection) =>
				(!connection.disconnectedAt || isSignInExpired(connection)) &&
				(!only || only.includes(connection.id)),
		)
		.map(({ id, disconnectedAt }) => ({
			id,
			isExpired: disconnectedAt !== null,
		}));
	if (accounts.length === 0) return as("off", connector);
	const isReady = accounts.some(({ isExpired }) => !isExpired);
	return as(isReady ? "ready" : "expired", connector, accounts);
}

/**
 * The apps these groups' Devs may use now, each with the member whose access it is. An app is not among them once
 * that member left the group or the organization (also when they came back), or no longer has the plugin.
 */
export async function lentPlugins(
	agentIds: string[],
	app?: string,
): Promise<LentPlugin[]> {
	if (agentIds.length === 0) return [];
	const rows = await db
		.select({
			agentId: chatsAgentPlugins.agentId,
			groupId: chatsAgentPlugins.groupId,
			organizationId: chatsAgents.organizationId,
			app: chatsAgentPlugins.app,
			userId: chatsAgentPlugins.userId,
			connectionIds: chatsAgentPlugins.connectionIds,
			name: users.name,
			email: users.email,
			turnedOnAt: chatsAgentPlugins.createdAt,
			joinedAt: members.createdAt,
		})
		.from(chatsAgentPlugins)
		.innerJoin(
			chatsAgents,
			and(
				eq(chatsAgents.id, chatsAgentPlugins.agentId),
				eq(chatsAgents.groupId, chatsAgentPlugins.groupId),
			),
		)
		.innerJoin(
			chatsGroupMembers,
			and(
				eq(chatsGroupMembers.groupId, chatsAgentPlugins.groupId),
				eq(chatsGroupMembers.userId, chatsAgentPlugins.userId),
			),
		)
		.innerJoin(
			members,
			and(
				eq(members.organizationId, chatsAgents.organizationId),
				eq(members.userId, chatsAgentPlugins.userId),
			),
		)
		.innerJoin(users, eq(users.id, chatsAgentPlugins.userId))
		.where(
			and(
				inArray(chatsAgentPlugins.agentId, agentIds),
				app === undefined ? undefined : eq(chatsAgentPlugins.app, app),
			),
		)
		.orderBy(asc(chatsAgentPlugins.app));
	const inOrganization = new Map(
		rows
			.filter((row) => row.joinedAt <= row.turnedOnAt)
			.map((row) => [`${row.agentId}/${row.app}`, row]),
	);
	const checked = await Promise.all(
		[...inOrganization.values()].map(async (row): Promise<LentPlugin[]> => {
			const { state, connector, accounts } = await pluginState(
				row.userId,
				row.organizationId,
				row.app,
				row.connectionIds,
			);
			if (state === "off") return [];
			return [
				{
					agentId: row.agentId,
					groupId: row.groupId,
					organizationId: row.organizationId,
					app: row.app,
					connector,
					userId: row.userId,
					connectionIds: accounts.map(({ id }) => id),
					userName: row.name || (row.email.split("@")[0] ?? row.email),
					state,
				},
			];
		}),
	);
	return checked.flat();
}
