import { db } from "@superset/db/client";
import {
	automationTriggers,
	chatsAgents,
	connections,
	users,
} from "@superset/db/schema";
import {
	type DraftTrigger,
	TRIGGER_KIND_CONNECTOR,
} from "@superset/shared/automation-triggers";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import {
	appLabel,
	type LentPlugin,
	lentPlugins,
} from "../../../lentPlugins/lentPlugins";
import { toUser } from "../../../views";
import { needsAccount } from "../needsAccount";
import {
	isPersonalApp,
	type TriggerAccount,
	type TriggerAccounts,
} from "../triggerAccounts";

type Lender = Pick<LentPlugin, "userId" | "connectionIds">;

/** Trigger apps whose accounts a member lends a group's Dev, with whose they are. Empty for a person's own Dev. */
export type Lenders = ReadonlyMap<string, Lender>;

/**
 * Whose account a group's Dev uses for its triggers in each app: the member's who turned the app's plugin on for it.
 * Only where the plugin and the triggers use one connection; a sign-in the member did not turn on stays theirs.
 */
export async function lendersOf(dev: {
	id: string;
	ownerUserId: string | null;
}): Promise<Lenders> {
	const lent = dev.ownerUserId === null ? await lentPlugins([dev.id]) : [];
	return new Map(
		lent
			.filter(
				({ app, connector }) =>
					connector !== null && TRIGGER_KIND_CONNECTOR[app] === connector,
			)
			.map(({ app, userId, connectionIds }) => [
				app,
				{ userId, connectionIds },
			]),
	);
}

/** Whose account a new trigger of the app listens on. */
export const listenerOf = (
	app: string,
	dev: { lenders: Lenders; accountUserId: string },
): string => dev.lenders.get(app)?.userId ?? dev.accountUserId;

/** The accounts a trigger of the app can listen on: where a member turned the app on for the Dev, only those they lent. */
export function accountsFor(
	app: string,
	dev: { lenders: Lenders; accountUserId: string },
	accounts: TriggerAccounts,
): TriggerAccount[] {
	const theirs = accounts.of(app, listenerOf(app, dev));
	const lender = dev.lenders.get(app);
	return lender && isPersonalApp(app)
		? theirs.filter(({ id }) => lender.connectionIds.includes(id))
		: theirs;
}

/** New triggers of an app a member turned on name that member's account, so they stop with it and never move to another's. */
export function pinToLent<T extends DraftTrigger>(
	triggers: T[],
	dev: { lenders: Lenders; accountUserId: string },
	accounts: TriggerAccounts,
	stored: ReadonlySet<string>,
): T[] {
	return triggers.map((trigger) => {
		const { kind } = trigger.config;
		if (
			!dev.lenders.has(kind) ||
			trigger.connectionId ||
			!isPersonalApp(kind) ||
			(trigger.id && stored.has(trigger.id))
		)
			return trigger;
		const [only, ...others] = accountsFor(kind, dev, accounts);
		if (!only || others.length > 0) {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: only
					? `More than one ${appLabel(kind)} account is connected: choose one`
					: `${appLabel(kind)} is not connected`,
			});
		}
		return { ...trigger, connectionId: only.id };
	});
}

/**
 * Why a group Dev's automation cannot listen any more, or null: a trigger of it needs an account that no member lends
 * the Dev now. `askedBy`: the person who resumes it; on their own account they may, on another's only while it is lent.
 */
export async function lapsedAccountOf(
	row: { id: string; ownerUserId: string; devAgentId: string },
	only: { triggerId?: string | null; askedBy?: string } = {},
): Promise<string | null> {
	const triggers = await db
		.select({
			kind: automationTriggers.kind,
			config: automationTriggers.config,
			connectionId: automationTriggers.connectionId,
			ownerKind: connections.ownerKind,
			person: { id: users.id, name: users.name, email: users.email },
			devOwnerId: chatsAgents.ownerUserId,
		})
		.from(automationTriggers)
		.innerJoin(chatsAgents, eq(chatsAgents.id, row.devAgentId))
		.leftJoin(connections, eq(connections.id, automationTriggers.connectionId))
		.leftJoin(users, eq(users.id, connections.connectedByUserId))
		.where(
			and(
				eq(automationTriggers.automationId, row.id),
				only.triggerId ? eq(automationTriggers.id, only.triggerId) : undefined,
			),
		);
	const lent = triggers.flatMap(
		({ kind, config, connectionId, ownerKind, person, devOwnerId }) => {
			if (devOwnerId !== null) return [];
			const needsLender = needsAccount([config as never]) !== null;
			const pinned = ownerKind === "user" ? person : null;
			const isOwn =
				!pinned ||
				(pinned.id === row.ownerUserId &&
					(only.askedBy === undefined || only.askedBy === pinned.id));
			return !needsLender && isOwn ? [] : [{ kind, pinned, connectionId }];
		},
	);
	if (lent.length === 0) return null;
	const lenders = await lendersOf({ id: row.devAgentId, ownerUserId: null });
	const lapsed = lent.find(({ kind, connectionId }) => {
		const lender = lenders.get(kind);
		return (
			!lender ||
			(connectionId !== null && !lender.connectionIds.includes(connectionId))
		);
	});
	if (!lapsed) return null;
	const whose = lapsed.pinned
		? `${toUser(lapsed.pinned).displayName}'s`
		: "a member's";
	return `It listens on ${whose} ${appLabel(lapsed.kind)} account, which this Dev may not use now. A member can turn on their own ${appLabel(lapsed.kind)} plugin for it on the chat's Plugins page; then add the trigger again.`;
}
