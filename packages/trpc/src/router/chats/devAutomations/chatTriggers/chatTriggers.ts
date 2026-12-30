import { db } from "@superset/db/client";
import {
	automations,
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
} from "@superset/db/schema";
import {
	TASK_UPDATES,
	type TriggerOutcome,
} from "@superset/dev-runtime/triggers";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, getTableColumns } from "drizzle-orm";
import { checkDevAccess } from "../../../automation/devTarget";
import { automationViews } from "../store";
import { countEvents, triggerEvents } from "../triggerEvents";
import { isPersonalApp, triggerAccounts } from "../utils/triggerAccounts";

const DAY_START_MAX_AGO_MS = 48 * 60 * 60 * 1000;

export interface ChatTrigger {
	id: string;
	title: string;
	devId: string;
	enabled: boolean;
	/** What it listens to first; null when nothing is left. */
	source: {
		kind: string;
		config: Record<string, unknown>;
		/** A person's own account shows only to them. */
		account: string | null;
	} | null;
	/** How many more things it listens to. */
	more: number;
	labels: Record<string, string>;
	today: number;
	/** The viewer is the Dev's owner. */
	canChange: boolean;
}

export interface ChatTriggers {
	triggers: ChatTrigger[];
	/** Comments on each Dev's tasks today. */
	taskUpdates: { devId: string; today: number }[];
}

export interface ChatTriggerEvent {
	id: string;
	at: Date;
	devId: string;
	title: string;
	from: string | null;
	outcome: TriggerOutcome;
	note: string | null;
	link: string | null;
	messageId: string | null;
	/** The thread it went to; null in the main chat. */
	threadId: string | null;
	taskId: string | null;
}

/** Who sees a chat's triggers and what came in on them: its members. */
async function assertMember(userId: string, chatId: string) {
	const [member] = await db
		.select({ userId: chatsGroupMembers.userId })
		.from(chatsGroupMembers)
		.where(
			and(
				eq(chatsGroupMembers.groupId, chatId),
				eq(chatsGroupMembers.userId, userId),
			),
		);
	if (!member)
		throw new TRPCError({ code: "NOT_FOUND", message: "Group not found" });
}

const devsIn = (chatId: string) =>
	db
		.select({
			id: chatsAgents.id,
			organizationId: chatsAgents.organizationId,
			ownerUserId: chatsAgents.ownerUserId,
		})
		.from(chatsGroupAgents)
		.innerJoin(chatsAgents, eq(chatsAgents.id, chatsGroupAgents.agentId))
		.where(eq(chatsGroupAgents.groupId, chatId));

/** The triggers of the Devs in a chat that send events there, for any of its members. `dayStart`: the viewer's midnight. */
export async function chatTriggers(
	userId: string,
	chatId: string,
	dayStart: Date,
): Promise<ChatTriggers> {
	await assertMember(userId, chatId);
	const [devs, rows] = await Promise.all([
		devsIn(chatId),
		db
			.select(getTableColumns(automations))
			.from(automations)
			.innerJoin(
				chatsGroupAgents,
				and(
					eq(chatsGroupAgents.agentId, automations.devAgentId),
					eq(chatsGroupAgents.groupId, automations.devGroupId),
				),
			)
			.where(eq(automations.devGroupId, chatId))
			.orderBy(desc(automations.createdAt)),
	]);
	const [dev] = devs;
	if (!dev) return { triggers: [], taskUpdates: [] };
	const since = new Date(
		Math.max(dayStart.getTime(), Date.now() - DAY_START_MAX_AGO_MS),
	);
	const withTriggers = devs.filter(({ id }) =>
		rows.some((row) => row.devAgentId === id),
	);
	const [views, accounts, counts, accesses] = await Promise.all([
		automationViews(rows),
		triggerAccounts(dev.organizationId),
		countEvents(
			{
				triggerIds: rows.map((row) => row.id),
				devIds: devs.map(({ id }) => id),
				chatIds: [chatId],
				taskUpdates: true,
			},
			since,
		),
		Promise.all(withTriggers.map(({ id }) => checkDevAccess(userId, id))),
	]);
	const changeable = new Set(
		withTriggers.flatMap(({ id }, index) => {
			const access = accesses[index];
			return access?.ok && access.canChange ? [id] : [];
		}),
	);
	const owners = new Map(devs.map(({ id, ownerUserId }) => [id, ownerUserId]));
	return {
		triggers: views.flatMap((view) => {
			if (!view.devId) return [];
			const [source, ...others] = view.triggers;
			const person = owners.get(view.devId) ?? view.ownerUserId;
			const showsAccount =
				source && (person === userId || !isPersonalApp(source.kind));
			return [
				{
					id: view.id,
					title: view.name,
					devId: view.devId,
					enabled: view.enabled,
					source: source
						? {
								kind: source.kind,
								config: { ...source.config },
								account: showsAccount ? accounts.labelOf(source, person) : null,
							}
						: null,
					more: others.length,
					labels: view.triggerLabels,
					today: counts.byTrigger.get(view.id) ?? 0,
					canChange: changeable.has(view.devId),
				},
			];
		}),
		taskUpdates: devs.map(({ id }) => ({
			devId: id,
			today: counts.commentsByDev.get(id) ?? 0,
		})),
	};
}

/** What came in on a trigger of the chat, or on its Task updates, for any of its members. */
export async function chatTriggerEvents(
	userId: string,
	input: {
		chatId: string;
		triggerId: string;
		devId?: string;
		limit: number;
		cursor: number;
	},
): Promise<{ events: ChatTriggerEvent[]; nextCursor: number | null }> {
	await assertMember(userId, input.chatId);
	const isTaskUpdates = input.triggerId === TASK_UPDATES;
	const devs = (await devsIn(input.chatId))
		.map(({ id }) => id)
		.filter((id) => !input.devId || id === input.devId);
	if (!isTaskUpdates) {
		const [row] = await db
			.select({ devId: automations.devAgentId })
			.from(automations)
			.where(
				and(
					eq(automations.id, input.triggerId),
					eq(automations.devGroupId, input.chatId),
				),
			);
		if (!row?.devId || !devs.includes(row.devId))
			throw new TRPCError({ code: "NOT_FOUND", message: "Trigger not found" });
	}
	const { events, nextOffset } = await triggerEvents(
		{
			triggerIds: isTaskUpdates ? [] : [input.triggerId],
			devIds: devs,
			chatIds: [input.chatId],
			taskUpdates: isTaskUpdates,
		},
		{ since: new Date(0), limit: input.limit, offset: input.cursor },
	);
	return {
		events: events.map((event) => ({
			id: event.id,
			at: event.at,
			devId: event.devId,
			title: event.title,
			from: event.from,
			outcome: event.outcome,
			note: event.note,
			link: event.link,
			messageId: event.messageId,
			threadId: event.threadId,
			taskId: event.taskId,
		})),
		nextCursor: nextOffset,
	};
}
