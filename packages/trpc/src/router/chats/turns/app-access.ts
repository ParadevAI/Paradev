import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsAppCalls,
	chatsGroupAgents,
} from "@superset/db/schema";
import { and, eq } from "drizzle-orm";
import {
	appLabel,
	type LentPlugin,
	lentPlugins,
	PARADEV_APP,
	titled,
} from "../lentPlugins/lentPlugins";
import { BoxRequestError, requestTurn } from "./box-auth";
import type { BoxKeys } from "./box-tokens";

/** Whose access a Dev's call uses, and who asked for the turn it is part of. */
export interface AppCaller {
	agentId: string;
	organizationId: string;
	/** Whose access the call uses: the Dev's owner, or the member who turned the app on for a group's Dev. */
	ownerUserId: string;
	askedByUserId: string | null;
	groupId: string;
	/** `paradev`, or the name of one of that person's plugins. */
	app: string;
	/** The only accounts the call may use, where a member turned on some of theirs; null for all of the person's. */
	connectionIds: string[] | null;
}

/** What a turn tells the box about an app the Dev may use. */
export interface TurnApp {
	name: string;
	displayName: string;
	description: string;
	/** Where the app's tools are served, under the API's routes for boxes. */
	path: string;
	accounts: string[];
	/** The plugin this app serves, the owner's or for a group's Dev a member's; absent for Paradev itself. */
	plugin?: string;
}

type AgentRow = typeof chatsAgents.$inferSelect;

/** A Dev acts in Paradev only as its owner, and only when the owner switched that on. A group's Dev has no owner: see `lentPlugins`. */
export const mayUseParadev = (
	agent: Pick<AgentRow, "kind" | "ownerUserId" | "paradevAccess">,
): agent is typeof agent & { ownerUserId: string } =>
	agent.kind !== "group" &&
	agent.kind !== "added" &&
	agent.ownerUserId !== null &&
	agent.paradevAccess;

/** The owner's plugins a Dev may use. A group's Dev has none: see `lentPlugins`. */
export const devPlugins = (
	agent: Pick<AgentRow, "kind" | "ownerUserId" | "plugins">,
): string[] =>
	agent.kind === "group" || agent.kind === "added" || !agent.ownerUserId
		? []
		: agent.plugins;

/** MCP server names take letters, digits, `_` and `-`. */
const pluginAppName = (plugin: string) =>
	`plugin-${plugin.replace(/[^A-Za-z0-9_-]/g, "-")}`;

const pluginApp = (plugin: string, owner: string) => ({
	name: pluginAppName(plugin),
	displayName: titled(plugin),
	description: `${owner}'s ${titled(plugin)}, through their Paradev plugin. Everything you do there is done as ${owner}.`,
	path: `apps/plugins/${encodeURIComponent(plugin)}/mcp`,
	plugin,
});

const paradevApp = (owner: string, webUrl: string) => ({
	name: PARADEV_APP,
	displayName: "Paradev",
	description: `${owner}'s Paradev: list projects and hosts, create workspaces, start a chat session with a coding agent in one (\`sessions_create\`, which people can read and reply to from this chat) or a terminal agent (\`agents_create\`), read and message those sessions, and manage tasks and automations. Everything you do there is done as ${owner}. Link a workspace in a reply as [its name](${webUrl.replace(/\/+$/, "")}/workspaces/<workspace id>).`,
	path: `apps/${PARADEV_APP}/mcp`,
});

/** The apps of a person's own Dev, with its owner's access. */
export function turnApps(
	agent: Pick<AgentRow, "kind" | "ownerUserId" | "paradevAccess" | "plugins">,
	ownerName: string | null,
	webUrl: string,
): TurnApp[] {
	const accounts = ownerName ? [ownerName] : [];
	return [
		...devPlugins(agent).map((plugin) => ({
			...pluginApp(plugin, "your owner"),
			accounts,
		})),
		...(mayUseParadev(agent)
			? [{ ...paradevApp("your owner", webUrl), accounts }]
			: []),
	];
}

/** The apps of a group's Dev, each with the access of the member who turned it on. */
export function lentTurnApps(lent: LentPlugin[], webUrl: string): TurnApp[] {
	const byName = lent.map(({ app, userName }) => ({
		...(app === PARADEV_APP
			? paradevApp(userName, webUrl)
			: pluginApp(app, userName)),
		accounts: [userName],
	}));
	return [
		...byName.filter((app) => app.name !== PARADEV_APP),
		...byName.filter((app) => app.name === PARADEV_APP),
	];
}

/**
 * Whose access a request to an app's tools uses: Paradev itself, or one of their plugins. The request carries the
 * turn's token, or comes from the box of a turn that runs in the box. A person's Dev acts as its owner, a group's Dev
 * as the member who turned the app on for it, for as long as that member may. Refused for a Dev that left the chat,
 * and for an app that is not switched on.
 */
export async function appCaller(
	keys: BoxKeys,
	headers: Headers,
	app: string = PARADEV_APP,
): Promise<AppCaller> {
	const claims = await requestTurn(keys, headers);
	const [agent] = await db
		.select()
		.from(chatsAgents)
		.where(eq(chatsAgents.id, claims.agentId));
	if (!agent) {
		throw new BoxRequestError(403, "no_apps", "This Dev is gone");
	}
	const [link] = await db
		.select({ agentId: chatsGroupAgents.agentId })
		.from(chatsGroupAgents)
		.where(
			and(
				eq(chatsGroupAgents.groupId, claims.groupId),
				eq(chatsGroupAgents.agentId, agent.id),
			),
		);
	if (!link) {
		throw new BoxRequestError(
			403,
			"forbidden",
			"This Dev is no longer in the chat",
		);
	}
	const call = {
		agentId: agent.id,
		organizationId: agent.organizationId,
		askedByUserId: claims.userId,
		groupId: claims.groupId,
		app,
	};
	if (agent.kind === "group" || agent.kind === "added") {
		const [lent] = await lentPlugins([agent.id], app);
		if (!lent || lent.groupId !== claims.groupId) {
			throw new BoxRequestError(
				403,
				"no_apps",
				`No member has ${appLabel(app)} turned on for this Dev now; a member can turn on their own on the chat's Plugins page`,
			);
		}
		return {
			...call,
			ownerUserId: lent.userId,
			connectionIds: lent.connectionIds,
		};
	}
	const allowed =
		app === PARADEV_APP
			? mayUseParadev(agent)
			: devPlugins(agent).includes(app);
	if (!allowed || !agent.ownerUserId) {
		throw new BoxRequestError(
			403,
			"not_selected",
			`${app === PARADEV_APP ? "Paradev" : titled(app)} isn't switched on for this Dev; its owner can switch it on in the Dev's settings`,
		);
	}
	return { ...call, ownerUserId: agent.ownerUserId, connectionIds: null };
}

/** `appCaller` for Paradev's own tools. */
export const paradevCaller = (keys: BoxKeys, headers: Headers) =>
	appCaller(keys, headers);

/** A host answers `{ workspace: { id } }`; the cloud answers the workspace's own row. */
export function createdWorkspaceId(result: unknown): string | null {
	if (!result || typeof result !== "object") return null;
	const { workspace, id } = result as {
		workspace?: { id?: unknown };
		id?: unknown;
	};
	const found = workspace?.id ?? id;
	return typeof found === "string" ? found : null;
}

export async function recordAppCall(
	caller: AppCaller,
	call: { tool: string; ok: boolean; result?: unknown },
): Promise<void> {
	await db.insert(chatsAppCalls).values({
		organizationId: caller.organizationId,
		agentId: caller.agentId,
		ownerUserId: caller.ownerUserId,
		askedByUserId: caller.askedByUserId,
		groupId: caller.groupId,
		app: caller.app,
		tool: call.tool,
		ok: call.ok,
		workspaceId:
			call.ok && caller.app === PARADEV_APP && call.tool === "workspaces_create"
				? createdWorkspaceId(call.result)
				: null,
	});
}
