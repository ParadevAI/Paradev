import { db, dbWs } from "@superset/db/client";
import {
	automationRuns,
	automations,
	automationTriggers,
	chatsTurns,
} from "@superset/db/schema";
import { draftTriggerSchema } from "@superset/shared/automation-triggers";
import {
	AUTOMATIONS_REQUIRED_PLAN,
	planAllowsAutomations,
} from "@superset/shared/billing";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { organizationPlan } from "../../../lib/billing/plan";
import { planRequiredError } from "../../../trpc";
import {
	checkDevAccess,
	checkDevTarget,
	type DevTargetCheck,
} from "../../automation/devTarget";
import { refreshScheduleNextRuns } from "../../automation/helpers";
import { saveTriggerSet } from "../../automation/triggerSet";
import {
	generateWebhookToken,
	hashWebhookToken,
} from "../../automation/webhookSecret";
import { joinSlackTriggerChannels } from "../../integration/slack/joinChannels";
import { chatsProcedure } from "../utils/chatsProcedure";
import { devRunStatus } from "./utils/devRunStatus";

const PROMPT_MAX = 20_000;
const RUNS_MAX = 50;

const nameInput = z.string().trim().min(1).max(200);
const promptInput = z.string().trim().min(1).max(PROMPT_MAX);
const triggersInput = z.array(draftTriggerSchema).min(1).max(25);
const idInput = z.object({ id: z.string().uuid() });

type Automation = typeof automations.$inferSelect;
type DevAutomation = Automation & { devAgentId: string; devGroupId: string };

function assertAllowed(
	check: DevTargetCheck,
): asserts check is Extract<DevTargetCheck, { ok: true }> {
	if (!check.ok) {
		throw new TRPCError({ code: check.code, message: check.message });
	}
}

async function assertPlan(organizationId: string) {
	if (planAllowsAutomations(await organizationPlan(organizationId))) return;
	throw planRequiredError({
		message: "Automations require the Pro plan.",
		i18nKey: "serverError.automation.automationsRequireThePro",
		requiredPlan: AUTOMATIONS_REQUIRED_PLAN,
	});
}

const notFound = () =>
	new TRPCError({ code: "NOT_FOUND", message: "Automation not found" });

/** A Dev automation the person has access to through its Dev. `author`: only the person who made it. */
async function devAutomationFor(
	userId: string,
	id: string,
	opts: { author: boolean },
): Promise<DevAutomation> {
	const [row] = await db
		.select()
		.from(automations)
		.where(and(eq(automations.id, id), isNotNull(automations.devAgentId)));
	if (!row?.devAgentId || !row.devGroupId) throw notFound();
	const access = await checkDevAccess(userId, row.devAgentId);
	if (!access.ok) throw notFound();
	if (opts.author && row.ownerUserId !== userId) {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Only the person who made this automation can change it",
		});
	}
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

async function views(rows: Automation[]) {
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
		enabled: row.enabled,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
		triggers: triggers
			.filter((trigger) => trigger.automationId === row.id)
			.map(({ automationId: _automationId, ...trigger }) => trigger),
	}));
}

async function view(row: Automation) {
	const [one] = await views([row]);
	if (!one) throw notFound();
	return one;
}

/** The trigger of a Dev automation the person made, for its secret. */
async function authoredTrigger(userId: string, triggerId: string) {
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
	await devAutomationFor(userId, trigger.automationId, { author: true });
	return trigger;
}

/**
 * Automations that target a Dev: each run is a turn for the Dev in its chat.
 * A person's own Dev is only its owner's to use, a group's Dev any member's.
 * Only the person who made an automation changes or resumes it; anyone with
 * access to the Dev may pause or delete it.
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
			return views(rows);
		}),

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
			const created = await dbWs.transaction(async (tx) => {
				const [row] = await tx
					.insert(automations)
					.values({
						organizationId: check.organizationId,
						ownerUserId: userId,
						name: input.name,
						prompt: input.prompt,
						agent: "dev",
						...target,
						tags: [],
					})
					.returning();
				if (!row) throw new Error("The automation was not stored");
				await saveTriggerSet(tx, {
					automationId: row.id,
					organizationId: check.organizationId,
					triggers: input.triggers,
				});
				return row;
			});
			await joinSlackTriggerChannels(
				check.organizationId,
				userId,
				input.triggers,
			);
			return view(created);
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
			const existing = await devAutomationFor(userId, input.id, {
				author: true,
			});
			const target = {
				devAgentId: existing.devAgentId,
				devGroupId: input.chatId ?? existing.devGroupId,
			};
			assertAllowed(await checkDevTarget(userId, target));
			const updated = await dbWs.transaction(async (tx) => {
				const [row] = await tx
					.update(automations)
					.set({
						devGroupId: target.devGroupId,
						...(input.name !== undefined ? { name: input.name } : {}),
						...(input.prompt !== undefined ? { prompt: input.prompt } : {}),
					})
					.where(eq(automations.id, existing.id))
					.returning();
				if (!row) throw notFound();
				if (input.triggers) {
					await saveTriggerSet(tx, {
						automationId: row.id,
						organizationId: row.organizationId,
						triggers: input.triggers,
					});
				}
				return row;
			});
			if (input.triggers) {
				await joinSlackTriggerChannels(
					updated.organizationId,
					userId,
					input.triggers,
				);
			}
			return view(updated);
		}),

	pause: chatsProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		await devAutomationFor(ctx.session.user.id, input.id, { author: false });
		const [row] = await db
			.update(automations)
			.set({ enabled: false })
			.where(eq(automations.id, input.id))
			.returning();
		if (!row) throw notFound();
		return view(row);
	}),

	resume: chatsProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		const userId = ctx.session.user.id;
		const existing = await devAutomationFor(userId, input.id, {
			author: true,
		});
		const check = await checkDevTarget(userId, existing);
		assertAllowed(check);
		await assertPlan(check.organizationId);
		const resumed = await dbWs.transaction(async (tx) => {
			const [row] = await tx
				.update(automations)
				.set({ enabled: true })
				.where(eq(automations.id, input.id))
				.returning();
			if (!row) throw notFound();
			// Occurrences missed while paused do not all run at once.
			if (!existing.enabled) await refreshScheduleNextRuns(tx, row.id);
			return row;
		});
		return view(resumed);
	}),

	delete: chatsProcedure.input(idInput).mutation(async ({ ctx, input }) => {
		await devAutomationFor(ctx.session.user.id, input.id, { author: false });
		await db.delete(automations).where(eq(automations.id, input.id));
		return { id: input.id };
	}),

	runs: chatsProcedure
		.input(
			idInput.extend({
				limit: z.number().int().min(1).max(RUNS_MAX).default(20),
			}),
		)
		.query(async ({ ctx, input }) => {
			await devAutomationFor(ctx.session.user.id, input.id, { author: false });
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
			const trigger = await authoredTrigger(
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
			const trigger = await authoredTrigger(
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
