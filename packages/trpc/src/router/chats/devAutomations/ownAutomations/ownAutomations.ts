import { db } from "@superset/db/client";
import {
	automations,
	chatsAgents,
	chatsMessages,
	chatsTurns,
	users,
} from "@superset/db/schema";
import type {
	AutomationActions,
	OwnAutomation,
	TriggerChoices,
} from "@superset/dev-runtime/chatTools";
import {
	ROUTINE_TRIGGERS_MAX,
	routineProblem,
} from "@superset/shared/agent-routines";
import type { DraftTrigger } from "@superset/shared/automation-triggers";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { checkDevRuns } from "../../../automation/devTarget";
import {
	type TriggerOption,
	triggerOptionSources,
} from "../../../integration/trigger-options";
import { type BoxClaims, BoxRequestError } from "../../turns/box-auth";
import { searchScope } from "../../turns/chat-search";
import { toUser } from "../../views";
import {
	AlreadyDone,
	addAutomation,
	automationViews,
	type ChangingTurn,
	changeAutomation,
	type DevAutomation,
	devAutomation,
	removeAutomation,
	switchAutomation,
	TooManyAutomations,
} from "../store";
import { assertPlan } from "../utils/assertPlan";
import { parseDevTriggers, shortTrigger } from "../utils/devTrigger";
import { nameInput, promptInput } from "../utils/inputs";
import { needsAccount } from "../utils/needsAccount";
import { triggerLabels } from "../utils/triggerLabels";

export const OWN_AUTOMATIONS_MAX = 20;
const CHOICES_MAX = 20;

/** The turns a person started. A task's turn may come from a Dev, so it is not one. */
const PERSON_STARTED: ReadonlySet<string> = new Set([
	"message",
	"answer",
	"task_comment",
]);

const triggersGiven = z
	.array(z.unknown())
	.min(1, "Give at least one trigger")
	.max(
		ROUTINE_TRIGGERS_MAX,
		`An automation of yours has at most ${ROUTINE_TRIGGERS_MAX} triggers`,
	);
const newAutomation = z.object({
	name: nameInput,
	prompt: promptInput,
	triggers: triggersGiven,
});
const automationPatch = newAutomation
	.partial()
	.refine(
		(patch) => Object.values(patch).some((value) => value !== undefined),
		"Say what to change: its name, its prompt or its triggers",
	);
const choicesQuery = z.object({
	source: z.string(),
	search: z.string().trim().max(200).optional(),
});

const refused = (status: number, code: string, message: string) =>
	new BoxRequestError(status, code, message);
const invalid = (message: string) => refused(400, "invalid", message);
const notFound = () =>
	refused(404, "not_found", "You have no such automation here: list them");

const RUN_REFUSAL = {
	NOT_FOUND: 404,
	FORBIDDEN: 403,
	PRECONDITION_FAILED: 409,
} as const;

/** Refuses a change from work no person started: an event's text must not set up more automations. */
async function assertPersonStarted(claims: BoxClaims) {
	const [turn] = await db
		.select({
			startedBy: chatsTurns.startedBy,
			superseded: chatsTurns.superseded,
		})
		.from(chatsTurns)
		.where(eq(chatsTurns.id, claims.turnId));
	if (!turn || !PERSON_STARTED.has(turn.startedBy)) {
		throw refused(
			403,
			"not_a_person",
			"You can make or change automations only when a person's message started your turn",
		);
	}
	if (turn.superseded)
		throw refused(
			409,
			"not_a_reply",
			"This turn was replaced by a newer message",
		);
}

async function changingDev(claims: BoxClaims) {
	await assertPersonStarted(claims);
	const dev = await checkDevRuns({
		devAgentId: claims.agentId,
		devGroupId: claims.groupId,
	});
	if (!dev.ok)
		throw refused(RUN_REFUSAL[dev.code], dev.code.toLowerCase(), dev.message);
	const accountUserId = dev.ownerUserId ?? claims.userId;
	if (!accountUserId)
		throw refused(403, "no_person", "This turn acts for nobody");
	return { ...dev, accountUserId };
}

const SCHEDULE_PROBLEMS = {
	nothing_to_do: "it never runs",
	invalid_schedule: "its rrule or timezone is not valid",
	too_frequent: "it runs more than once an hour",
	in_the_past: "it never runs again",
} as const;

/** The triggers a Dev gave, checked, with the names of their ids. */
async function checkedTriggers(
	given: unknown[],
	dev: Awaited<ReturnType<typeof changingDev>>,
): Promise<{ triggers: DraftTrigger[]; labels: Record<string, string> }> {
	const now = new Date();
	const triggers = parseDevTriggers(given, now);
	const configs = triggers.map((trigger) => trigger.config);
	const lacksAccount = dev.ownerUserId === null ? needsAccount(configs) : null;
	if (lacksAccount) throw invalid(lacksAccount);
	for (const [index, config] of configs.entries()) {
		if (config.kind !== "schedule") continue;
		const problem = routineProblem({ schedule: config, triggers: [] }, now);
		if (problem)
			throw invalid(`Trigger ${index + 1}: ${SCHEDULE_PROBLEMS[problem]}`);
	}
	const { labels, unknown } = await triggerLabels(configs, {
		organizationId: dev.organizationId,
		userId: dev.accountUserId,
	});
	if (unknown.length) {
		throw invalid(
			`Not found: ${unknown.join(", ")}. Look up the id with the trigger options`,
		);
	}
	return { triggers, labels };
}

/** The Dev's automation, in the chats whose automations its turn's chat may see. */
async function own(claims: BoxClaims, id: string): Promise<DevAutomation> {
	const row = z.string().uuid().safeParse(id).success
		? await devAutomation(id)
		: null;
	if (!row || row.devAgentId !== claims.agentId) throw notFound();
	if (!(await searchScope(claims)).includes(row.devGroupId)) throw notFound();
	return row;
}

async function views(
	rows: (typeof automations.$inferSelect)[],
	groupId: string,
): Promise<OwnAutomation[]> {
	const makerIds = [
		...new Set(
			rows.flatMap((row) => (row.createdByDev ? [] : [row.ownerUserId])),
		),
	];
	const [shown, makers] = await Promise.all([
		automationViews(rows),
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
	return shown.map((view) => ({
		id: view.id,
		name: view.name,
		prompt: view.prompt,
		paused: !view.enabled,
		here: view.chatId === groupId,
		madeBy: view.createdByDev
			? "you"
			: (names.get(view.ownerUserId) ?? "a person"),
		triggers: view.triggers.map(shortTrigger),
		names: view.triggerLabels,
	}));
}

async function viewOf(
	row: typeof automations.$inferSelect,
	claims: BoxClaims,
): Promise<OwnAutomation> {
	const [view] = await views([row], claims.groupId);
	if (!view) throw notFound();
	return view;
}

const changing = (claims: BoxClaims, toolCallId?: string): ChangingTurn => ({
	agentId: claims.agentId,
	groupId: claims.groupId,
	turnId: claims.turnId,
	...(toolCallId ? { toolCallId } : {}),
});

/** The automation a tool call changed when it ran before, or null: its card says which. */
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
				`You have ${OWN_AUTOMATIONS_MAX} automations, which is the most. Delete one first`,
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

const parse = <T>(schema: z.ZodType<T>, input: unknown): T => {
	const parsed = schema.safeParse(input);
	if (parsed.success) return parsed.data;
	const issue = parsed.error.issues[0];
	const at = issue?.path.join(".");
	throw invalid(`${at ? `${at}: ` : ""}${issue?.message ?? "Invalid"}`);
};

export async function listOwn(claims: BoxClaims): Promise<OwnAutomation[]> {
	const rows = await db
		.select()
		.from(automations)
		.where(
			and(
				eq(automations.devAgentId, claims.agentId),
				inArray(automations.devGroupId, await searchScope(claims)),
			),
		)
		.orderBy(desc(automations.createdAt));
	return views(rows, claims.groupId);
}

export async function createOwn(
	claims: BoxClaims,
	input: unknown,
	toolCallId?: string,
): Promise<OwnAutomation> {
	const { name, prompt, triggers: given } = parse(newAutomation, input);
	const dev = await changingDev(claims);
	return once(
		claims,
		toolCallId,
		async () => {
			await assertPlan(dev.organizationId);
			const { triggers, labels } = await checkedTriggers(given, dev);
			const row = await addAutomation(
				{
					organizationId: dev.organizationId,
					ownerUserId: dev.accountUserId,
					accountUserId: dev.accountUserId,
					devAgentId: claims.agentId,
					devGroupId: claims.groupId,
					name,
					prompt,
					triggers,
					labels,
				},
				{ turn: changing(claims, toolCallId), max: OWN_AUTOMATIONS_MAX },
			);
			return viewOf(row, claims);
		},
		async (id) => viewOf(await own(claims, id), claims),
	);
}

export async function changeOwn(
	claims: BoxClaims,
	id: string,
	input: unknown,
	toolCallId?: string,
): Promise<OwnAutomation> {
	const patch = parse(automationPatch, input);
	const dev = await changingDev(claims);
	const row = await own(claims, id);
	return once(
		claims,
		toolCallId,
		async () => {
			const checked = patch.triggers
				? await checkedTriggers(patch.triggers, dev)
				: {};
			const changed = await changeAutomation(
				row,
				{
					accountUserId: dev.accountUserId,
					name: patch.name,
					prompt: patch.prompt,
					...checked,
				},
				changing(claims, toolCallId),
			);
			return viewOf(changed, claims);
		},
		() => viewOf(row, claims),
	);
}

export async function switchOwn(
	claims: BoxClaims,
	id: string,
	enabled: boolean,
	toolCallId?: string,
): Promise<OwnAutomation> {
	const dev = await changingDev(claims);
	const row = await own(claims, id);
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

export async function deleteOwn(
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

const OPTION_GROUPS: Record<string, string> = {
	slack: "slack",
	github: "github",
	linear: "linear",
	sentry: "sentry",
	notion: "notion",
	microsoft_teams: "microsoftTeams",
	gmail: "google",
};

/** The names and ids a trigger of the source can use, from the accounts the Dev has. */
export async function triggerChoices(
	claims: BoxClaims,
	input: unknown,
): Promise<TriggerChoices> {
	const { source, search } = parse(choicesQuery, input);
	const sources = triggerOptionSources[OPTION_GROUPS[source] ?? ""];
	if (!sources)
		throw invalid(
			`Options are for ${Object.keys(OPTION_GROUPS).join(", ")}. A schedule needs none`,
		);
	const [dev] = await db
		.select({
			organizationId: chatsAgents.organizationId,
			ownerUserId: chatsAgents.ownerUserId,
		})
		.from(chatsAgents)
		.where(eq(chatsAgents.id, claims.agentId));
	const userId = dev?.ownerUserId ?? claims.userId;
	if (!dev || !userId)
		throw refused(403, "no_person", "This turn acts for nobody");
	const words = search?.replace(/^#/, "").toLowerCase();
	const matches = (option: TriggerOption) =>
		!words ||
		`${option.hint ?? ""}/${option.label}`.toLowerCase().includes(words);
	const lists = await Promise.all(
		Object.entries(sources).map(async ([field, load]) => {
			const all = await load({
				organizationId: dev.organizationId,
				userId,
			}).catch((error: unknown) => {
				console.error(`[chats] options ${source}.${field} failed:`, error);
				return [];
			});
			const found = all.filter(matches);
			return {
				field,
				total: found.length,
				options: found.slice(0, CHOICES_MAX).map(({ id, label, hint }) => ({
					id,
					name: hint ? `${hint}/${label}` : label,
				})),
			};
		}),
	);
	return { source, lists: lists.filter((list) => list.total > 0) };
}

/** The `automations` tool of a turn's step, as the Dev in its turn's chat. */
export const stepAutomations = (claims: BoxClaims): AutomationActions => ({
	list: () => listOwn(claims),
	options: (query) => triggerChoices(claims, query),
	create: (input, toolCallId) => createOwn(claims, input, toolCallId),
	update: (id, input, toolCallId) => changeOwn(claims, id, input, toolCallId),
	pause: (id, toolCallId) => switchOwn(claims, id, false, toolCallId),
	resume: (id, toolCallId) => switchOwn(claims, id, true, toolCallId),
	delete: (id, toolCallId) => deleteOwn(claims, id, toolCallId),
});
