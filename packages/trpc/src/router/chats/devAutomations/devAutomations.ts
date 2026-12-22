import { db } from "@superset/db/client";
import {
	automationRuns,
	automations,
	automationTriggers,
	chatsTurns,
} from "@superset/db/schema";
import { TASK_UPDATES } from "@superset/dev-runtime/triggers";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
	checkDevAccess,
	checkDevTarget,
	type DevRunCheck,
	NOT_THE_OWNER,
} from "../../automation/devTarget";
import {
	generateWebhookToken,
	hashWebhookToken,
} from "../../automation/webhookSecret";
import { chatsProcedure } from "../utils/chatsProcedure";
import { chatTriggerEvents, chatTriggers } from "./chatTriggers";
import {
	addAutomation,
	automationViews,
	changeAutomation,
	type DevAutomation,
	devAutomation,
	removeAutomation,
	switchAutomation,
} from "./store";
import { assertPlan } from "./utils/assertPlan";
import { devRunStatus } from "./utils/devRunStatus";
import { nameInput, promptInput, triggersInput } from "./utils/inputs";
import { needsAccount } from "./utils/needsAccount";
import { leftAccountOf } from "./utils/personLeft";
import { triggerAccounts } from "./utils/triggerAccounts";
import { triggerLabels } from "./utils/triggerLabels";

const RUNS_MAX = 50;
const EVENTS_MAX = 200;

const idInput = z.object({ id: z.string().uuid() });
const chatInput = z.object({ chatId: z.string().uuid() });

function assertAllowed<T extends { ok: true }>(
	check: T | Extract<DevRunCheck, { ok: false }>,
): asserts check is T {
	if (!check.ok) {
		throw new TRPCError({ code: check.code, message: check.message });
	}
}

const notFound = () =>
	new TRPCError({ code: "NOT_FOUND", message: "Automation not found" });

/** A Dev automation the person sees through its Dev. `change`: only the Dev's owner. */
async function devAutomationFor(
	userId: string,
	id: string,
	opts: { change: boolean },
): Promise<{ row: DevAutomation; accountUserId: string }> {
	const row = await devAutomation(id);
	if (!row) throw notFound();
	const access = await checkDevAccess(userId, row.devAgentId);
	if (!access.ok) throw notFound();
	if (opts.change && !access.canChange) {
		throw new TRPCError({ code: "FORBIDDEN", message: NOT_THE_OWNER });
	}
	return { row, accountUserId: access.ownerUserId ?? userId };
}

async function labelsFor(
	triggers: z.infer<typeof triggersInput>,
	dev: { organizationId: string; ownerUserId: string | null },
	userId: string,
) {
	const configs = triggers.map((trigger) => trigger.config);
	const lacksAccount = dev.ownerUserId === null ? needsAccount(configs) : null;
	if (lacksAccount)
		throw new TRPCError({ code: "BAD_REQUEST", message: lacksAccount });
	return triggerLabels(configs, {
		organizationId: dev.organizationId,
		userId,
	});
}

/** A pinned account is one of the person's the triggers listen for; a pin that is stored already stays. */
async function assertAccounts(
	triggers: z.infer<typeof triggersInput>,
	listensFor: { organizationId: string; userId: string },
	automationId?: string,
) {
	const pinned = triggers.filter(({ connectionId }) => connectionId);
	if (pinned.length === 0) return;
	const [accounts, stored] = await Promise.all([
		triggerAccounts(listensFor.organizationId),
		automationId
			? db
					.select({
						id: automationTriggers.id,
						connectionId: automationTriggers.connectionId,
					})
					.from(automationTriggers)
					.where(eq(automationTriggers.automationId, automationId))
			: [],
	]);
	const isAllowed = ({ id, connectionId, config }: (typeof pinned)[number]) =>
		stored.some((row) => row.id === id && row.connectionId === connectionId) ||
		accounts
			.of(config.kind, listensFor.userId)
			.some((account) => account.id === connectionId);
	if (!pinned.every(isAllowed)) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: "That account is not connected here: choose one of your own",
		});
	}
}

async function view(row: typeof automations.$inferSelect) {
	const [one] = await automationViews([row]);
	if (!one) throw notFound();
	return one;
}

/** A trigger of a Dev automation the person may change, for its secret. */
async function changeableTrigger(userId: string, triggerId: string) {
	const [trigger] = await db
		.select({
			id: automationTriggers.id,
			kind: automationTriggers.kind,
			automationId: automationTriggers.automationId,
		})
		.from(automationTriggers)
		.where(eq(automationTriggers.id, triggerId));
	if (!trigger) {
		throw new TRPCError({ code: "NOT_FOUND", message: "Trigger not found" });
	}
	await devAutomationFor(userId, trigger.automationId, { change: true });
	return trigger;
}

/**
 * Automations that belong to a Dev: each run is a turn for the Dev in its chat,
 * with the Dev's access. The Dev's owner changes them; the Dev changes its own
 * through its tools. A group's members see the ones of the group's Dev.
 */
export const devAutomationsRouter = {
	list: chatsProcedure
		.input(z.object({ devId: z.string().uuid() }))
		.query(async ({ ctx, input }) => {
			assertAllowed(await checkDevAccess(ctx.session.user.id, input.devId));
			const rows = await db
				.select()
				.from(automations)
				.where(eq(automations.devAgentId, input.devId))
				.orderBy(desc(automations.createdAt));
			return automationViews(rows);
		}),

	listForChat: chatsProcedure
		.input(chatInput.extend({ dayStart: z.iso.datetime({ offset: true }) }))
		.query(({ ctx, input }) =>
			chatTriggers(ctx.session.user.id, input.chatId, new Date(input.dayStart)),
		),

	/** What came in on one trigger of the chat, or its Task updates, newest first. */
	eventsForChat: chatsProcedure
		.input(
			chatInput.extend({
				triggerId: z.union([z.string().uuid(), z.literal(TASK_UPDATES)]),
				/** Only this Dev's; for Task updates, where the chat may have several. */
				devId: z.string().uuid().optional(),
				limit: z.number().int().min(1).max(EVENTS_MAX).default(50),
				cursor: z.number().int().min(0).default(0),
			}),
		)
		.query(({ ctx, input }) => chatTriggerEvents(ctx.session.user.id, input)),

	create: chatsProcedure
		.input(
			z.object({
				devId: z.string().uuid(),
				chatId: z.string().uuid(),
				name: nameInput,
				prompt: promptInput,
				triggers: triggersInput,
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const target = { devAgentId: input.devId, devGroupId: input.chatId };
			const check = await checkDevTarget(userId, target);
			assertAllowed(check);
			await assertPlan(check.organizationId);
			const accountUserId = check.ownerUserId ?? userId;
			await assertAccounts(input.triggers, {
				organizationId: check.organizationId,
				userId: accountUserId,
			});
			return view(
				await addAutomation({
					...target,
					organizationId: check.organizationId,
					ownerUserId: userId,
					accountUserId,
					name: input.name,
					prompt: input.prompt,
					triggers: input.triggers,
					labels: await labelsFor(input.triggers, check, accountUserId),
				}),
			);
		}),

	update: chatsProcedure
		.input(
			idInput.extend({
				chatId: z.string().uuid().optional(),
				name: nameInput.optional(),
				prompt: promptInput.optional(),
				triggers: triggersInput.optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const { row, accountUserId } = await devAutomationFor(userId, input.id, {
				change: true,
			});
			const devGroupId = input.chatId ?? row.devGroupId;
			const check = await checkDevTarget(userId, { ...row, devGroupId });
			assertAllowed(check);
			if (input.triggers) {
				await assertAccounts(
					input.triggers,
					{
						organizationId: check.organizationId,
						userId: check.ownerUserId ?? row.ownerUserId,
					},
					row.id,
				);
			}
			return view(
				await changeAutomation(row, {
					accountUserId,
					devGroupId,
					name: input.name,
					prompt: input.prompt,
					...(input.triggers
						? {
								triggers: input.triggers,
								labels: await labelsFor(input.triggers, check, accountUserId),
							}
						: {}),
				}),
			);
		}),

	pause: chatsProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const { row } = await devAutomationFor(ctx.session.user.id, input.id, {
			change: true,
		});
		return view(await switchAutomation(row, false));
	}),

	resume: chatsProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const userId = ctx.session.user.id;
		const { row } = await devAutomationFor(userId, input.id, { change: true });
		const left = row.enabled ? null : await leftAccountOf(row);
		if (left)
			throw new TRPCError({ code: "PRECONDITION_FAILED", message: left });
		const check = await checkDevTarget(userId, row);
		assertAllowed(check);
		await assertPlan(check.organizationId);
		return view(await switchAutomation(row, true));
	}),

	delete: chatsProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const { row } = await devAutomationFor(ctx.session.user.id, input.id, {
			change: true,
		});
		await removeAutomation(row);
		return { id: row.id };
	}),

	runs: chatsProcedure
		.input(
			idInput.extend({
				limit: z.number().int().min(1).max(RUNS_MAX).default(20),
			}),
		)
		.query(async ({ ctx, input }) => {
			await devAutomationFor(ctx.session.user.id, input.id, { change: false });
			const rows = await db
				.select({
					id: automationRuns.id,
					createdAt: automationRuns.createdAt,
					runStatus: automationRuns.status,
					runError: automationRuns.error,
					triggerKind: automationTriggers.kind,
					turnId: chatsTurns.id,
					chatId: chatsTurns.groupId,
					turnStatus: chatsTurns.status,
					turnError: chatsTurns.error,
					superseded: chatsTurns.superseded,
				})
				.from(automationRuns)
				.leftJoin(
					automationTriggers,
					eq(automationTriggers.id, automationRuns.triggerId),
				)
				.leftJoin(chatsTurns, eq(chatsTurns.automationRunId, automationRuns.id))
				.where(eq(automationRuns.automationId, input.id))
				.orderBy(desc(automationRuns.createdAt), desc(automationRuns.id))
				.limit(input.limit);
			return rows.map((row) => ({
				id: row.id,
				createdAt: row.createdAt,
				triggerKind: row.triggerKind,
				turnId: row.turnId,
				chatId: row.chatId,
				...devRunStatus(
					{ status: row.runStatus, error: row.runError },
					row.turnStatus && row.superseded !== null
						? {
								status: row.turnStatus,
								error: row.turnError,
								superseded: row.superseded,
							}
						: null,
				),
			}));
		}),

	/** A new bearer token for a webhook trigger, shown once; only its hash is kept. */
	rotateWebhookSecret: chatsProcedure
		.input(z.object({ triggerId: z.string().uuid() }))
		.mutation(async ({ ctx, input }) => {
			const trigger = await changeableTrigger(
				ctx.session.user.id,
				input.triggerId,
			);
			if (trigger.kind !== "webhook") {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Webhook trigger not found",
				});
			}
			const { token, prefix } = generateWebhookToken();
			const rotatedAt = new Date();
			await db
				.update(automationTriggers)
				.set({
					secretHash: hashWebhookToken(token),
					secretPrefix: prefix,
					secretRotatedAt: rotatedAt,
				})
				.where(eq(automationTriggers.id, trigger.id));
			return { triggerId: trigger.id, token, prefix, rotatedAt };
		}),

	/** A provider's signing secret for a trigger, kept as given: its verifier needs the raw key. */
	setTriggerSecret: chatsProcedure
		.input(
			z.object({
				triggerId: z.string().uuid(),
				secret: z.string().min(1).max(500),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const trigger = await changeableTrigger(
				ctx.session.user.id,
				input.triggerId,
			);
			if (trigger.kind === "webhook") {
				throw new TRPCError({
					code: "NOT_FOUND",
					message: "Trigger not found",
				});
			}
			const prefix = input.secret.slice(0, 12);
			const rotatedAt = new Date();
			await db
				.update(automationTriggers)
				.set({
					secretHash: input.secret,
					secretPrefix: prefix,
					secretRotatedAt: rotatedAt,
				})
				.where(eq(automationTriggers.id, trigger.id));
			return { triggerId: trigger.id, prefix, rotatedAt };
		}),
} satisfies TRPCRouterRecord;
