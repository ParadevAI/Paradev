import { join } from "node:path";
import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsTurns,
	users,
} from "@superset/db/schema";
import {
	type AgentFile,
	agentSkillFiles,
} from "@superset/dev-runtime/agentFiles";
import {
	buildDevDefinition,
	type DevDefinition,
} from "@superset/dev-runtime/definition";
import {
	buildSkillIndex,
	createPluginReader,
	createSkillStore,
	type OrganizationBundle,
	type PluginReader,
	type PluginRef,
	type SkillStore,
} from "@superset/dev-runtime/skills";
import {
	DEFAULT_MARKETPLACE,
	firstPartyManifest,
	organizationMarketplace,
} from "@superset/shared/plugins";
import { and, eq } from "drizzle-orm";
import { env } from "../../../env";
import {
	accessiblePlugin,
	memberRole,
	organizationBundleKey,
} from "../../../lib/organization-plugins";
import { getObject } from "../../../lib/r2";
import { creatorPlugins } from "../../../lib/sandbox/plugins";
import { lentPlugins, PARADEV_APP } from "../lentPlugins/lentPlugins";
import { toUser } from "../views";
import { devPlugins, lentTurnApps, turnApps } from "./app-access";
import { DAILY_TOKEN_LIMIT } from "./box-api";

/** The first-party plugin trees that ship with the API build, from apps/api's folder. */
const SHIPPED_PLUGINS_DIR = join(process.cwd(), "../../plugins");

/** The stored bundle of an organization plugin the person whose plugin it is may use, as plugins.organization.bundle serves it. */
function organizationBundleReader(
	organizationId: string,
	personOf: (plugin: string) => string | null | undefined,
) {
	return async (plugin: PluginRef): Promise<OrganizationBundle | null> => {
		if (plugin.marketplace !== organizationMarketplace(organizationId))
			return null;
		const userId = personOf(plugin.name);
		if (!userId) return null;
		const role = await memberRole(userId, organizationId);
		const row = await accessiblePlugin(organizationId, role, plugin.name);
		if (!row) return null;
		const object = await getObject(
			organizationBundleKey(organizationId, row.contentHash),
		);
		if (!object) return null;
		return {
			version: row.version,
			contentHash: row.contentHash,
			bundle: new Uint8Array(await object.arrayBuffer()),
		};
	};
}

/** A person's plugins that a Dev may use, as they installed them, the list a cloud box gets; a first-party one not installed is at its shipped version. */
async function installedDevPlugins(
	names: string[],
	ownerUserId: string | null,
	organizationId: string,
): Promise<PluginRef[]> {
	if (names.length === 0) return [];
	const installs = await creatorPlugins(ownerUserId, organizationId);
	return names.flatMap((name): PluginRef[] => {
		const install = installs.find((plugin) => plugin.name === name);
		if (install)
			return install.enabled
				? [
						{
							name,
							marketplace: install.marketplace,
							version: install.version,
						},
					]
				: [];
		const manifest = firstPartyManifest(name);
		return manifest
			? [{ name, marketplace: DEFAULT_MARKETPLACE, version: manifest.version }]
			: [];
	});
}

/** The same rule as the engine's: the turn is in a 1:1 between the Dev and its owner. */
async function ownerOneToOne(
	agentId: string,
	groupId: string,
	parentTurnId: string | null,
): Promise<boolean> {
	if (parentTurnId) return false;
	const [row] = await db
		.select({ kind: chatsGroups.kind })
		.from(chatsAgents)
		.innerJoin(
			chatsGroupMembers,
			and(
				eq(chatsGroupMembers.groupId, groupId),
				eq(chatsGroupMembers.userId, chatsAgents.ownerUserId),
			),
		)
		.innerJoin(chatsGroups, eq(chatsGroups.id, groupId))
		.where(eq(chatsAgents.id, agentId));
	return row?.kind === "direct";
}

/** The same rule as the engine's: another Dev, not an added one, asks in a chat the owner is in. */
async function devAsk(
	agentId: string,
	groupId: string,
	parentTurnId: string | null,
): Promise<boolean> {
	if (!parentTurnId) return false;
	const [asker] = await db
		.select({ kind: chatsAgents.kind })
		.from(chatsTurns)
		.innerJoin(chatsAgents, eq(chatsAgents.id, chatsTurns.agentId))
		.where(eq(chatsTurns.id, parentTurnId));
	if (asker?.kind === "added") return false;
	const [row] = await db
		.select({ id: chatsAgents.id })
		.from(chatsAgents)
		.innerJoin(
			chatsGroupMembers,
			and(
				eq(chatsGroupMembers.groupId, groupId),
				eq(chatsGroupMembers.userId, chatsAgents.ownerUserId),
			),
		)
		.where(eq(chatsAgents.id, agentId));
	return row !== undefined;
}

interface ResolveDeps {
	readFiles: () => Promise<AgentFile[]>;
	/** Reads a plugin's files; the shipped trees and the organization's stored bundles unless a test gives another. */
	readPlugin?: PluginReader;
	dailyTokens?: number;
}

/** The Dev's definition for a turn, with the skill store its skills load from and the Dev's files. */
export async function resolveTurnDev(
	input: {
		devId: string;
		turnId: string;
		/** The turn's row when the caller already read it. */
		turn?: Pick<
			typeof chatsTurns.$inferSelect,
			"agentId" | "groupId" | "parentTurnId"
		>;
	},
	deps: ResolveDeps,
): Promise<{
	definition: DevDefinition;
	store: SkillStore;
	files: AgentFile[];
}> {
	const turnRead =
		input.turn ??
		db
			.select({
				agentId: chatsTurns.agentId,
				groupId: chatsTurns.groupId,
				parentTurnId: chatsTurns.parentTurnId,
			})
			.from(chatsTurns)
			.where(eq(chatsTurns.id, input.turnId))
			.then(([found]) => found);
	const asking = Promise.resolve(turnRead).then((found) =>
		found
			? Promise.all([
					ownerOneToOne(input.devId, found.groupId, found.parentTurnId),
					devAsk(input.devId, found.groupId, found.parentTurnId),
				])
			: null,
	);
	const [turn, [row], files, asks] = await Promise.all([
		turnRead,
		db
			.select({ agent: chatsAgents, owner: users })
			.from(chatsAgents)
			.leftJoin(users, eq(users.id, chatsAgents.ownerUserId))
			.where(eq(chatsAgents.id, input.devId)),
		deps.readFiles(),
		asking,
	]);
	if (!turn || !asks || turn.agentId !== input.devId) {
		throw new Error(`turn ${input.turnId} is not a turn of ${input.devId}`);
	}
	if (!row) throw new Error(`the Dev ${input.devId} is gone`);
	const { agent } = row;
	const ownerName = row.owner ? toUser(row.owner).displayName : null;
	const groupTitle =
		(agent.kind === "group" || agent.kind === "added") && agent.groupId
			? db
					.select({ title: chatsGroups.title })
					.from(chatsGroups)
					.where(eq(chatsGroups.id, agent.groupId))
					.then(([group]) => group?.title ?? null)
			: null;
	const isGroups = agent.kind === "group" || agent.kind === "added";
	const lent = isGroups ? await lentPlugins([agent.id]) : [];
	const lenders = new Map(lent.map(({ app, userId }) => [app, userId]));
	const store = createSkillStore({
		readPlugin:
			deps.readPlugin ??
			createPluginReader({
				shippedDir: SHIPPED_PLUGINS_DIR,
				readOrganizationBundle: organizationBundleReader(
					agent.organizationId,
					(plugin) => (isGroups ? lenders.get(plugin) : agent.ownerUserId),
				),
			}),
		devFiles: agentSkillFiles(files),
	});
	const [isOwnerOneToOne, isDevAsk] = asks;
	const [skills, groupName] = await Promise.all([
		buildSkillIndex({
			store,
			plugins: isGroups
				? (
						await Promise.all(
							lent
								.filter(({ app }) => app !== PARADEV_APP)
								.map(({ app, userId }) =>
									installedDevPlugins([app], userId, agent.organizationId),
								),
						)
					).flat()
				: await installedDevPlugins(
						devPlugins(agent),
						agent.ownerUserId,
						agent.organizationId,
					),
			onMissingBundle: (plugin) =>
				console.warn(
					`[chats] Dev ${agent.id}: no bundle for the ${plugin.name} plugin at ${plugin.version}; its skills are left out of this turn`,
				),
		}),
		groupTitle,
	]);
	const definition = buildDevDefinition({
		devId: agent.id,
		chatId: turn.groupId,
		dev: {
			kind: agent.kind,
			name: agent.name,
			description: agent.description,
		},
		groupName,
		ownerName,
		ownerOneToOne: isOwnerOneToOne,
		devAsk: isDevAsk,
		apps: isGroups
			? lentTurnApps(lent, env.NEXT_PUBLIC_WEB_URL)
			: turnApps(agent, ownerName, env.NEXT_PUBLIC_WEB_URL),
		skills,
		dailyTokens: deps.dailyTokens ?? DAILY_TOKEN_LIMIT,
	});
	return { definition, store, files };
}
