import { db, dbWs } from "@superset/db/client";
import {
	automations,
	automationTriggers,
	type ChatsAutomationChange,
	chatsAgents,
	chatsGroupAgents,
	chatsMessages,
} from "@superset/db/schema";
import type { DraftTrigger } from "@superset/shared/automation-triggers";
import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import { and, count, eq, inArray, isNotNull } from "drizzle-orm";
import {
	type AutomationDbExecutor,
	refreshScheduleNextRuns,
} from "../../../automation/helpers";
import { saveTriggerSet } from "../../../automation/triggerSet";
import { joinSlackTriggerChannels } from "../../../integration/slack/joinChannels";
import { publishChats } from "../../publish";
import { messageView } from "../../views";
import { publishAutomationsChanged } from "../utils/publishAutomationsChanged";

type Automation = typeof automations.$inferSelect;
type Message = typeof chatsMessages.$inferSelect;
export type DevAutomation = Automation & {
	devAgentId: string;
	devGroupId: string;
};

/** The Dev's turn that makes a change: its card goes in that turn's chat, once per tool call. */
export interface ChangingTurn {
	agentId: string;
	groupId: string;
	turnId: string;
	toolCallId?: string;
}

/** The same tool call already made its change. */
export class AlreadyDone extends Error {}
export class TooManyAutomations extends Error {}

export async function devAutomation(id: string): Promise<DevAutomation | null> {
	const [row] = await db
		.select()
		.from(automations)
		.where(and(eq(automations.id, id), isNotNull(automations.devAgentId)));
	return row ? asDevs(row) : null;
}

function asDevs(row: Automation | undefined): DevAutomation {
	if (!row?.devAgentId || !row.devGroupId)
		throw new Error("The automation was not stored");
	return { ...row, devAgentId: row.devAgentId, devGroupId: row.devGroupId };
}

const triggerColumns = {
	id: automationTriggers.id,
	automationId: automationTriggers.automationId,
	kind: automationTriggers.kind,
	config: automationTriggers.config,
	connectionId: automationTriggers.connectionId,
	nextRunAt: automationTriggers.nextRunAt,
	secretPrefix: automationTriggers.secretPrefix,
	secretRotatedAt: automationTriggers.secretRotatedAt,
};

export async function automationViews(rows: Automation[]) {
	const triggers = rows.length
		? await db
				.select(triggerColumns)
				.from(automationTriggers)
				.where(
					inArray(
						automationTriggers.automationId,
						rows.map((row) => row.id),
					),
				)
				.orderBy(automationTriggers.createdAt)
		: [];
	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		prompt: row.prompt,
		devId: row.devAgentId,
		chatId: row.devGroupId,
		ownerUserId: row.ownerUserId,
		createdByDev: row.createdByDev,
		enabled: row.enabled,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
		triggerLabels: row.triggerLabels ?? {},
		triggers: triggers
			.filter((trigger) => trigger.automationId === row.id)
			.map(({ automationId: _automationId, ...trigger }) => trigger),
	}));
}

const VERB: Record<ChatsAutomationChange["action"], string> = {
	created: "Added",
	changed: "Changed",
	paused: "Paused",
	resumed: "Resumed",
	deleted: "Removed",
};

/** The Dev's card for its change, in the change's own transaction, so neither is there without the other. */
async function insertCard(
	tx: AutomationDbExecutor,
	turn: ChangingTurn | undefined,
	action: ChatsAutomationChange["action"],
	row: Automation,
): Promise<Message | undefined> {
	if (!turn) return undefined;
	const triggers = await tx
		.select({
			kind: automationTriggers.kind,
			config: automationTriggers.config,
		})
		.from(automationTriggers)
		.where(eq(automationTriggers.automationId, row.id))
		.orderBy(automationTriggers.createdAt);
	const [message] = await tx
		.insert(chatsMessages)
		.values({
			groupId: turn.groupId,
			authorAgentId: turn.agentId,
			turnId: turn.turnId,
			toolCallId: turn.toolCallId ?? null,
			text: `${VERB[action]} the trigger “${row.name}”`,
			automationChange: {
				automationId: row.id,
				name: row.name,
				action,
				triggers: triggers.map(({ kind, config }) => ({
					kind,
					config: { ...config },
				})),
				labels: row.triggerLabels ?? {},
			},
		})
		.onConflictDoNothing()
		.returning();
	if (!message) throw new AlreadyDone();
	return message;
}

async function announce(card: Message | undefined, groupIds: string[]) {
	for (const groupId of new Set(groupIds)) publishAutomationsChanged(groupId);
	if (!card) return;
	publishChats(chatsGroupChannel(card.groupId), {
		type: "message.created",
		message: await messageView(card),
		task: null,
	});
}

/** The account a Dev's one Slack trigger is pinned to. */
const pinnedAccount = (triggers: DraftTrigger[]) =>
	triggers.length === 1 ? (triggers[0]?.connectionId ?? undefined) : undefined;

/** `accountUserId`: whose connection joins the triggers' Slack channels. */
export async function addAutomation(
	input: {
		organizationId: string;
		ownerUserId: string;
		accountUserId: string;
		devAgentId: string;
		devGroupId: string;
		name: string;
		prompt: string;
		triggers: DraftTrigger[];
		labels: Record<string, string>;
	},
	by: { turn?: ChangingTurn; max?: number } = {},
): Promise<Automation> {
	const { row, card } = await dbWs.transaction(async (tx) => {
		if (by.max !== undefined) {
			await tx
				.select({ id: chatsAgents.id })
				.from(chatsAgents)
				.where(eq(chatsAgents.id, input.devAgentId))
				.for("update");
			const [has] = await tx
				.select({ total: count() })
				.from(automations)
				// A Dev cannot list or remove the ones of a chat it left.
				.innerJoin(
					chatsGroupAgents,
					and(
						eq(chatsGroupAgents.agentId, automations.devAgentId),
						eq(chatsGroupAgents.groupId, automations.devGroupId),
					),
				)
				.where(eq(automations.devAgentId, input.devAgentId));
			if ((has?.total ?? 0) >= by.max) throw new TooManyAutomations();
		}
		const [row] = await tx
			.insert(automations)
			.values({
				organizationId: input.organizationId,
				ownerUserId: input.ownerUserId,
				createdByDev: by.turn !== undefined,
				name: input.name,
				prompt: input.prompt,
				agent: "dev",
				devAgentId: input.devAgentId,
				devGroupId: input.devGroupId,
				triggerLabels: input.labels,
				tags: [],
			})
			.returning();
		if (!row) throw new Error("The automation was not stored");
		await saveTriggerSet(tx, {
			automationId: row.id,
			organizationId: input.organizationId,
			triggers: input.triggers,
		});
		return { row, card: await insertCard(tx, by.turn, "created", row) };
	});
	await joinSlackTriggerChannels(
		input.organizationId,
		input.accountUserId,
		input.triggers,
		pinnedAccount(input.triggers),
	);
	await announce(card, [input.devGroupId]);
	return row;
}

export async function changeAutomation(
	existing: DevAutomation,
	change: {
		accountUserId: string;
		devGroupId?: string;
		name?: string;
		prompt?: string;
		triggers?: DraftTrigger[];
		labels?: Record<string, string>;
	},
	turn?: ChangingTurn,
): Promise<Automation> {
	const { triggers, accountUserId } = change;
	const { row, card } = await dbWs.transaction(async (tx) => {
		const [row] = await tx
			.update(automations)
			.set({
				devGroupId: change.devGroupId,
				name: change.name,
				prompt: change.prompt,
				triggerLabels: change.labels,
			})
			.where(eq(automations.id, existing.id))
			.returning();
		if (!row) throw new Error("The automation is gone");
		if (triggers) {
			await saveTriggerSet(tx, {
				automationId: row.id,
				organizationId: row.organizationId,
				triggers,
			});
		}
		return { row, card: await insertCard(tx, turn, "changed", row) };
	});
	if (triggers) {
		await joinSlackTriggerChannels(
			row.organizationId,
			accountUserId,
			triggers,
			pinnedAccount(triggers),
		);
	}
	await announce(card, [
		existing.devGroupId,
		row.devGroupId ?? existing.devGroupId,
	]);
	return row;
}

/** Pauses or resumes; one that is already so stays as it is, and posts no card. */
export async function switchAutomation(
	existing: DevAutomation,
	enabled: boolean,
	turn?: ChangingTurn,
): Promise<Automation> {
	if (existing.enabled === enabled) return existing;
	const { row, card } = await dbWs.transaction(async (tx) => {
		const [row] = await tx
			.update(automations)
			.set({ enabled })
			.where(eq(automations.id, existing.id))
			.returning();
		if (!row) throw new Error("The automation is gone");
		// Occurrences missed while paused do not all run at once.
		if (enabled) await refreshScheduleNextRuns(tx, row.id);
		return {
			row,
			card: await insertCard(tx, turn, enabled ? "resumed" : "paused", row),
		};
	});
	await announce(card, [existing.devGroupId]);
	return row;
}

export async function removeAutomation(
	existing: DevAutomation,
	turn?: ChangingTurn,
): Promise<void> {
	const card = await dbWs.transaction(async (tx) => {
		const card = await insertCard(tx, turn, "deleted", existing);
		await tx.delete(automations).where(eq(automations.id, existing.id));
		return card;
	});
	await announce(card, [existing.devGroupId]);
}
