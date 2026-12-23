import { db } from "@superset/db/client";
import {
	automations,
	automationTriggers,
	chatsMessages,
	users,
} from "@superset/db/schema";
import type { TriggerActions } from "@superset/dev-runtime/chatTools";
import type {
	OwnTrigger,
	TriggerConfigValue,
	TriggerList,
} from "@superset/dev-runtime/triggers";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { BoxClaims } from "../../turns/box-auth";
import { searchScope } from "../../turns/chat-search";
import { toUser } from "../../views";
import {
	AlreadyDone,
	addAutomation,
	automationViews,
	type ChangingTurn,
	changeAutomation,
	type DevAutomation,
	removeAutomation,
	switchAutomation,
	TooManyAutomations,
} from "../store";
import { countEvents } from "../triggerEvents";
import { assertPlan } from "../utils/assertPlan";
import { shortConfig } from "../utils/devTrigger";
import { nameInput, promptInput } from "../utils/inputs";
import { lapsedAccountOf, listenerOf } from "../utils/lentAccount";
import { leftAccountOf } from "../utils/personLeft";
import {
	isPersonalApp,
	type TriggerAccounts,
	triggerAccounts,
} from "../utils/triggerAccounts";
import { appName } from "../utils/triggerCatalogue";
import { listEvents, showEvent } from "./ownEvents";
import { triggerApps } from "./triggerApps";
import {
	type ActingDev,
	changingDev,
	readingDev,
	withAccount,
} from "./utils/actingDev";
import { dayStart, notFound, own, scopeOf } from "./utils/ownScope";
import { pageOf, parse, refused } from "./utils/refusals";
import { changedSource, newSource } from "./utils/triggerSource";

export const OWN_TRIGGERS_MAX = 20;

const configInput = z.record(
	z.string(),
	z.union([z.string(), z.number(), z.boolean(), z.array(z.string())], {
		error: "a config value is text, a number, true, false or a list of text",
	}),
);
const newTrigger = z.object({
	app: z.string().trim().toLowerCase().min(1),
	event: z.string().trim().toLowerCase().optional(),
	account: z.string().trim().min(1).optional(),
	config: configInput.default({}),
	title: nameInput,
	instructions: promptInput,
});
const triggerPatch = z
	.object({
		title: nameInput.optional(),
		instructions: promptInput.optional(),
		config: configInput.optional(),
	})
	.refine(
		(patch) => Object.values(patch).some((value) => value !== undefined),
		"Say what to change: its title, its instructions or its config",
	);
const listQuery = z.object(pageOf(25));

type StoredTrigger = Pick<
	typeof automationTriggers.$inferSelect,
	"kind" | "connectionId"
>;

/** Whether the trigger names an account of the member who turned its app on for the Dev. */
const listensOnLent = (
	trigger: StoredTrigger,
	lenders: ReadonlyMap<string, string>,
	accounts: TriggerAccounts,
): boolean => {
	const lender = lenders.get(trigger.kind);
	return (
		!!lender &&
		accounts
			.of(trigger.kind, lender)
			.some(({ id }) => id === trigger.connectionId)
	);
};

type Automation = typeof automations.$inferSelect;

async function views(
	rows: Automation[],
	claims: BoxClaims,
	today: Map<string, number>,
): Promise<OwnTrigger[]> {
	const [first] = rows;
	if (!first) return [];
	const makerIds = [
		...new Set(
			rows.flatMap((row) => (row.createdByDev ? [] : [row.ownerUserId])),
		),
	];
	const [shown, accounts, dev, makers] = await Promise.all([
		automationViews(rows),
		triggerAccounts(first.organizationId),
		readingDev(claims).then((dev) => withAccount(dev, claims)),
		makerIds.length
			? db
					.select({ id: users.id, name: users.name, email: users.email })
					.from(users)
					.where(inArray(users.id, makerIds))
			: [],
	]);
	const names = new Map(
		makers.map((maker) => [maker.id, toUser(maker).displayName]),
	);
	return shown.map((view) => {
		const [trigger, ...others] = view.triggers;
		const config = trigger?.config;
		const account = trigger
			? accounts.labelOf(
					trigger,
					dev.ownerUserId ??
						(listensOnLent(trigger, dev.lenders, accounts)
							? listenerOf(trigger.kind, dev)
							: view.ownerUserId),
				)
			: null;
		return {
			id: view.id,
			title: view.name,
			instructions: view.prompt,
			source: trigger
				? `${appName(trigger.kind)}${account ? ` · ${account}` : ""}`
				: "no app",
			event: config && "event" in config ? config.event : null,
			config: config ? shortConfig(config, view.triggerLabels) : {},
			more: others.length,
			today: today.get(view.id) ?? 0,
			paused: !view.enabled,
			here: view.chatId === claims.groupId,
			madeBy: view.createdByDev
				? "you"
				: (names.get(view.ownerUserId) ?? "a person"),
		};
	});
}

async function viewOf(row: Automation, claims: BoxClaims): Promise<OwnTrigger> {
	const { byTrigger } = await countEvents(
		scopeOf(claims, await searchScope(claims), [row.id]),
		dayStart(),
	);
	const [view] = await views([row], claims, byTrigger);
	if (!view) throw notFound();
	return view;
}

const changing = (claims: BoxClaims, toolCallId?: string): ChangingTurn => ({
	agentId: claims.agentId,
	groupId: claims.groupId,
	turnId: claims.turnId,
	...(toolCallId ? { toolCallId } : {}),
});

/** The trigger a tool call changed when it ran before, or null: its card says which. */
async function changedBefore(claims: BoxClaims, toolCallId?: string) {
	if (!toolCallId) return null;
	const [card] = await db
		.select({ change: chatsMessages.automationChange })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.turnId, claims.turnId),
				eq(chatsMessages.toolCallId, toolCallId),
			),
		);
	return card?.change?.automationId ?? null;
}

/** Runs a change once per tool call, and says its refusals the way the box routes do. */
async function once<T>(
	claims: BoxClaims,
	toolCallId: string | undefined,
	change: () => Promise<T>,
	again: (id: string) => Promise<T>,
): Promise<T> {
	const before = await changedBefore(claims, toolCallId);
	if (before) return again(before);
	try {
		return await change();
	} catch (error) {
		if (error instanceof AlreadyDone) {
			const id = await changedBefore(claims, toolCallId);
			if (id) return again(id);
		}
		if (error instanceof TooManyAutomations)
			throw refused(
				409,
				"too_many",
				`You have ${OWN_TRIGGERS_MAX} triggers in all your chats, which is the most. Remove one first`,
			);
		if (error instanceof TRPCError)
			throw refused(
				getHTTPStatusCodeFromError(error),
				error.code.toLowerCase(),
				error.message,
			);
		throw error;
	}
}

export async function listTriggers(
	claims: BoxClaims,
	query: unknown = {},
): Promise<TriggerList> {
	const { limit, offset } = parse(listQuery, query);
	const chatIds = await searchScope(claims);
	const mine = and(
		eq(automations.devAgentId, claims.agentId),
		inArray(automations.devGroupId, chatIds),
	);
	const [rows, [all]] = await Promise.all([
		db
			.select()
			.from(automations)
			.where(mine)
			.orderBy(desc(automations.createdAt), desc(automations.id))
			.limit(limit)
			.offset(offset),
		db.select({ total: count() }).from(automations).where(mine),
	]);
	const { byTrigger, commentsByDev } = await countEvents(
		scopeOf(
			claims,
			chatIds,
			rows.map((row) => row.id),
		),
		dayStart(),
	);
	const total = all?.total ?? 0;
	const next = offset + rows.length;
	return {
		triggers: await views(rows, claims, byTrigger),
		total,
		nextOffset: rows.length > 0 && next < total ? next : null,
		taskUpdatesToday: commentsByDev.get(claims.agentId) ?? 0,
	};
}

export async function addTrigger(
	claims: BoxClaims,
	input: unknown,
	toolCallId?: string,
): Promise<OwnTrigger> {
	const { title, instructions, ...source } = parse(newTrigger, input);
	const dev = await changingDev(claims);
	return once(
		claims,
		toolCallId,
		async () => {
			await assertPlan(dev.organizationId);
			const { trigger, labels } = await newSource(dev, source);
			const row = await addAutomation(
				{
					organizationId: dev.organizationId,
					ownerUserId: dev.accountUserId,
					accountUserId: listenerOf(trigger.config.kind, dev),
					devAgentId: claims.agentId,
					devGroupId: claims.groupId,
					name: title,
					prompt: instructions,
					triggers: [trigger],
					labels,
				},
				{ turn: changing(claims, toolCallId), max: OWN_TRIGGERS_MAX },
			);
			return viewOf(row, claims);
		},
		async (id) => viewOf(await own(claims, id), claims),
	);
}

/** A group's Dev has no accounts: a trigger listens with the account of the person who asked for it, unless a member lends the Dev theirs. */
async function notTheirAccount(userId: string, kind: string) {
	const [person] = await db
		.select({ id: users.id, name: users.name, email: users.email })
		.from(users)
		.where(eq(users.id, userId));
	const name = person ? toUser(person).displayName : "someone";
	return refused(
		403,
		"not_their_account",
		`This trigger listens with ${name}'s ${appName(kind)} account: only they can ask you to change its config`,
	);
}

async function newConfig(
	row: DevAutomation,
	given: Record<string, TriggerConfigValue>,
	dev: ActingDev,
) {
	const [stored, another] = await db
		.select()
		.from(automationTriggers)
		.where(eq(automationTriggers.automationId, row.id))
		.orderBy(asc(automationTriggers.createdAt))
		.limit(2);
	if (!stored || another)
		throw refused(
			409,
			"many_sources",
			"This trigger listens to more than one thing, so its config cannot be changed here: add new triggers and remove this one",
		);
	const isLent =
		dev.lenders.has(stored.kind) &&
		listensOnLent(
			stored,
			dev.lenders,
			await triggerAccounts(dev.organizationId),
		);
	if (
		!isLent &&
		dev.ownerUserId === null &&
		row.ownerUserId !== dev.accountUserId &&
		isPersonalApp(stored.kind)
	)
		throw await notTheirAccount(row.ownerUserId, stored.kind);
	const accountUserId = isLent
		? listenerOf(stored.kind, dev)
		: dev.accountUserId;
	const { trigger, labels } = await changedSource(
		dev,
		stored,
		given,
		accountUserId,
	);
	return { triggers: [trigger], labels, accountUserId };
}

export async function updateTrigger(
	claims: BoxClaims,
	id: string,
	input: unknown,
	toolCallId?: string,
): Promise<OwnTrigger> {
	const patch = parse(triggerPatch, input);
	const dev = await changingDev(claims);
	const row = await own(claims, id);
	return once(
		claims,
		toolCallId,
		async () =>
			viewOf(
				await changeAutomation(
					row,
					{
						accountUserId: dev.accountUserId,
						name: patch.title,
						prompt: patch.instructions,
						...(patch.config ? await newConfig(row, patch.config, dev) : {}),
					},
					changing(claims, toolCallId),
				),
				claims,
			),
		() => viewOf(row, claims),
	);
}

export async function switchTrigger(
	claims: BoxClaims,
	id: string,
	enabled: boolean,
	toolCallId?: string,
): Promise<OwnTrigger> {
	const dev = await changingDev(claims);
	const row = await own(claims, id);
	const left =
		enabled && !row.enabled
			? ((await leftAccountOf(row)) ??
				(await lapsedAccountOf(row, { askedBy: dev.accountUserId })))
			: null;
	if (left) throw refused(409, "person_left", left);
	return once(
		claims,
		toolCallId,
		async () => {
			if (enabled) await assertPlan(dev.organizationId);
			return viewOf(
				await switchAutomation(row, enabled, changing(claims, toolCallId)),
				claims,
			);
		},
		() => viewOf(row, claims),
	);
}

export async function removeTrigger(
	claims: BoxClaims,
	id: string,
	toolCallId?: string,
): Promise<void> {
	await changingDev(claims);
	await once(
		claims,
		toolCallId,
		async () =>
			removeAutomation(await own(claims, id), changing(claims, toolCallId)),
		async () => {},
	);
}

/** The `triggers` tool of a turn's step, as the Dev in its turn's chat. */
export const stepTriggers = (claims: BoxClaims): TriggerActions => ({
	apps: () => triggerApps(claims),
	list: (page) => listTriggers(claims, page),
	add: (input, toolCallId) => addTrigger(claims, input, toolCallId),
	update: (id, patch, toolCallId) =>
		updateTrigger(claims, id, patch, toolCallId),
	pause: (id, toolCallId) => switchTrigger(claims, id, false, toolCallId),
	resume: (id, toolCallId) => switchTrigger(claims, id, true, toolCallId),
	remove: (id, toolCallId) => removeTrigger(claims, id, toolCallId),
	events: (query) => listEvents(claims, query),
	event: (id) => showEvent(claims, id),
});
