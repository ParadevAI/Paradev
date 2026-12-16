import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsTurns,
	users,
} from "@superset/db/schema";
import { copySkillFiles } from "@superset/dev-runtime/agentFiles";
import {
	buildDevDefinition,
	type DevDefinition,
} from "@superset/dev-runtime/definition";
import {
	buildSkillIndex,
	createSkillStore,
} from "@superset/dev-runtime/skills";
import { firstPartyManifest } from "@superset/shared/plugins";
import { and, eq } from "drizzle-orm";
import { env } from "../../../env";
import { findListing } from "../registry/registry";
import { toUser } from "../views";
import { readAgentFiles } from "./agent-files";
import { devPlugins, turnApps } from "./app-access";
import { DAILY_TOKEN_LIMIT } from "./box-api";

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

export async function resolveDev(
	input: { devId: string; turnId: string },
	deps: {
		/** A plugin's packed bundle at one version from the bundle store; null when there is none. */
		readPluginBundle(
			plugin: string,
			version: string,
		): Promise<Uint8Array | null>;
		dailyTokens?: number;
	},
): Promise<DevDefinition> {
	const [turn] = await db
		.select({
			agentId: chatsTurns.agentId,
			groupId: chatsTurns.groupId,
			parentTurnId: chatsTurns.parentTurnId,
		})
		.from(chatsTurns)
		.where(eq(chatsTurns.id, input.turnId));
	if (!turn || turn.agentId !== input.devId) {
		throw new Error(`turn ${input.turnId} is not a turn of ${input.devId}`);
	}
	const [[row], copy] = await Promise.all([
		db
			.select({ agent: chatsAgents, owner: users })
			.from(chatsAgents)
			.leftJoin(users, eq(users.id, chatsAgents.ownerUserId))
			.where(eq(chatsAgents.id, input.devId)),
		readAgentFiles(input.devId),
	]);
	if (!row) throw new Error(`the Dev ${input.devId} is gone`);
	const { agent } = row;
	const ownerName = row.owner ? toUser(row.owner).displayName : null;
	const [group] =
		(agent.kind === "group" || agent.kind === "added") && agent.groupId
			? await db
					.select({ title: chatsGroups.title })
					.from(chatsGroups)
					.where(eq(chatsGroups.id, agent.groupId))
			: [];
	const listing = agent.listingSlug ? findListing(agent.listingSlug) : null;
	const store = createSkillStore({
		readPluginBundle: deps.readPluginBundle,
		devFiles: { ...listing?.skills, ...copySkillFiles(copy) },
	});
	const plugins = devPlugins(agent).flatMap((name) => {
		const manifest = firstPartyManifest(name);
		return manifest ? [{ name, version: manifest.version }] : [];
	});
	const [isOwnerOneToOne, isDevAsk, skills] = await Promise.all([
		ownerOneToOne(agent.id, turn.groupId, turn.parentTurnId),
		devAsk(agent.id, turn.groupId, turn.parentTurnId),
		buildSkillIndex({
			store,
			plugins,
			onMissingBundle: (plugin) =>
				console.warn(
					`[chats] Dev ${agent.id}: no bundle for the ${plugin.name} plugin at ${plugin.version}; its skills are left out of this turn`,
				),
		}),
	]);
	return buildDevDefinition({
		devId: agent.id,
		chatId: turn.groupId,
		dev: {
			kind: agent.kind,
			name: agent.name,
			description: agent.description,
		},
		groupName: group?.title ?? null,
		ownerName,
		ownerOneToOne: isOwnerOneToOne,
		devAsk: isDevAsk,
		apps: turnApps(agent, ownerName, env.NEXT_PUBLIC_WEB_URL),
		skills,
		dailyTokens: deps.dailyTokens ?? DAILY_TOKEN_LIMIT,
	});
}
