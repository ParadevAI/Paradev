import { latestBanEvent } from "@superset/auth/account-access";
import { db } from "@superset/db/client";
import {
	automationRuns,
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsMessages,
	chatsTurns,
	members,
} from "@superset/db/schema";
import { findOrgMembership } from "@superset/db/utils";
import { and, eq, isNull, notExists, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { posthog } from "../../../lib/analytics";
import { organizationFlagEnabled } from "../../../lib/feature-flags";
import { lapsedAccountOf } from "../../chats/devAutomations/utils/lentAccount";
import { publishAutomationsChanged } from "../../chats/devAutomations/utils/publishAutomationsChanged";
import { failRunEvent, postEventMessage } from "../../chats/eventMessages";
import { threadsOn } from "../../chats/threads/flag";
import { threadKey } from "../../chats/threads/threadKey";
import {
	enqueueAutomationTurn,
	type TurnDeps,
	TurnNotStarted,
	turnFlags,
} from "../../chats/turns/engine";
import { type Flags, LOOP_OUTSIDE_FLAG } from "../../chats/turns/loop-outside";
import { chatsTurnRuntime } from "../../chats/turns/runtime";
import type { DispatchableAutomation, DispatchOutcome } from "../dispatch";
import { causeEvent, type RunCause, runDedupTarget } from "../runCause";
import { devRunPrompt } from "./utils/devRunPrompt";
import { eventTitle } from "./utils/eventTitle";

const NOT_STARTED = "It could not start.";

/** A Dev, and the chat its automation turns run in. */
export interface DevTarget {
	devAgentId: string;
	devGroupId: string;
}

type Refusal = {
	ok: false;
	code: "NOT_FOUND" | "FORBIDDEN" | "PRECONDITION_FAILED";
	message: string;
};

/** `ownerUserId`: whose plugins and connections the Dev has; null for a group's Dev, which has the ones members turned on for it. */
type DevFacts = {
	ok: true;
	organizationId: string;
	ownerUserId: string | null;
};

export type DevRunCheck = DevFacts | Refusal;
/** `canChange`: the person is the Dev's owner, so they may change its automations and not only see them. */
export type DevAccessCheck = (DevFacts & { canChange: boolean }) | Refusal;

const refuse = (code: Refusal["code"], message: string): Refusal => ({
	ok: false,
	code,
	message,
});

/** The role in the chat of a member who is still in its organization. */
export async function roleIn(userId: string, groupId: string) {
	const [row] = await db
		.select({ role: chatsGroupMembers.role })
		.from(chatsGroupMembers)
		.innerJoin(chatsGroups, eq(chatsGroups.id, chatsGroupMembers.groupId))
		.innerJoin(
			members,
			and(
				eq(members.organizationId, chatsGroups.organizationId),
				eq(members.userId, chatsGroupMembers.userId),
			),
		)
		.where(
			and(
				eq(chatsGroupMembers.groupId, groupId),
				eq(chatsGroupMembers.userId, userId),
			),
		)
		.limit(1);
	return row?.role ?? null;
}

async function findDev(devAgentId: string) {
	const [dev] = await db
		.select({
			organizationId: chatsAgents.organizationId,
			ownerUserId: chatsAgents.ownerUserId,
			groupId: chatsAgents.groupId,
		})
		.from(chatsAgents)
		.where(eq(chatsAgents.id, devAgentId));
	return dev;
}

/**
 * Whether the person may see the Dev's automations: a person's own Dev only its
 * owner, a group's Dev a member of that group. A group's Dev has no owner of its
 * own, so the group's owner changes its automations.
 */
export async function checkDevAccess(
	userId: string,
	devAgentId: string,
): Promise<DevAccessCheck> {
	const dev = await findDev(devAgentId);
	if (!dev) return refuse("NOT_FOUND", "Dev not found");
	const { organizationId, ownerUserId } = dev;
	if (ownerUserId !== null) {
		const owns =
			ownerUserId === userId &&
			(await findOrgMembership({ userId, organizationId }));
		return owns
			? { ok: true, organizationId, ownerUserId, canChange: true }
			: refuse("FORBIDDEN", "Only its owner can use this Dev's triggers");
	}
	const role = dev.groupId ? await roleIn(userId, dev.groupId) : null;
	return role
		? { ok: true, organizationId, ownerUserId, canChange: role === "owner" }
		: refuse(
				"FORBIDDEN",
				"Only a member of its group can use this Dev's triggers",
			);
}

/**
 * Whether the Dev can run automations in the chat, whoever made them: it exists,
 * its owner is still in the organization, it is in the chat, and its organization
 * runs Devs outside their box. Checked at each run.
 */
export async function checkDevRuns(
	target: DevTarget,
	flags: Flags = posthog,
): Promise<DevRunCheck> {
	const dev = await findDev(target.devAgentId);
	if (!dev) return refuse("NOT_FOUND", "Dev not found");
	const { organizationId, ownerUserId } = dev;
	if (
		ownerUserId !== null &&
		!(await findOrgMembership({ userId: ownerUserId, organizationId }))
	) {
		return refuse("FORBIDDEN", "The Dev's owner left this organization");
	}
	if (ownerUserId !== null && (await latestBanEvent(ownerUserId))?.banned) {
		return refuse("FORBIDDEN", "The Dev's owner cannot start a run");
	}
	const [chat] = await db
		.select({ groupId: chatsGroupAgents.groupId })
		.from(chatsGroupAgents)
		.innerJoin(chatsGroups, eq(chatsGroups.id, chatsGroupAgents.groupId))
		.where(
			and(
				eq(chatsGroupAgents.groupId, target.devGroupId),
				eq(chatsGroupAgents.agentId, target.devAgentId),
				eq(chatsGroups.organizationId, organizationId),
			),
		)
		.limit(1);
	if (!chat) return refuse("NOT_FOUND", "The Dev is not in that chat");
	if (
		!(await organizationFlagEnabled(flags, LOOP_OUTSIDE_FLAG, organizationId))
	) {
		return refuse(
			"PRECONDITION_FAILED",
			`Devs have no triggers in this organization yet: it needs the ${LOOP_OUTSIDE_FLAG} feature on`,
		);
	}
	return { ok: true, organizationId, ownerUserId };
}

export const NOT_THE_OWNER = "Only the Dev's owner can change its triggers";

/** Whether the person may point an automation at the Dev in the chat: they own the Dev, are in the chat, and the Dev can run there. */
export async function checkDevTarget(
	userId: string,
	target: DevTarget,
	flags: Flags = posthog,
): Promise<DevRunCheck> {
	const access = await checkDevAccess(userId, target.devAgentId);
	if (!access.ok) return access;
	if (!access.canChange) return refuse("FORBIDDEN", NOT_THE_OWNER);
	const runs = await checkDevRuns(target, flags);
	if (!runs.ok) return runs;
	return (await roleIn(userId, target.devGroupId))
		? runs
		: refuse("NOT_FOUND", "The Dev is not in that chat");
}

/**
 * One run of an automation that targets a Dev: a turn for the Dev in its
 * chat, or in a thread there, linked to the run, for the Dev's owner. A Dev that cannot run there
 * rejects the run. A repeated cause finds its run and does nothing, unless an
 * earlier try stored that run but never gave it a turn: then it carries it on.
 */
export async function dispatchToDev(
	automation: DispatchableAutomation & DevTarget,
	cause: RunCause,
	deps: TurnDeps | null = chatsTurnRuntime(),
	now = new Date(),
): Promise<DispatchOutcome> {
	const outcome = await startRun(automation, cause, deps, now);
	if (outcome.status !== "conflict")
		publishAutomationsChanged(automation.devGroupId);
	return outcome;
}

async function startRun(
	automation: DispatchableAutomation & DevTarget,
	cause: RunCause,
	deps: TurnDeps | null,
	now: Date,
): Promise<DispatchOutcome> {
	const check = await checkDevRuns(automation, deps?.flags ?? posthog);
	const refusal = !check.ok
		? check.message
		: check.organizationId !== automation.organizationId
			? "The Dev is not in this automation's organization"
			: cause.triggerId
				? await lapsedAccountOf(automation, { triggerId: cause.triggerId })
				: null;
	const error = refusal ?? (deps ? null : "Devs do not run here");
	if (error !== null || !deps || !check.ok) {
		const [run] = await db
			.insert(automationRuns)
			.values({
				automationId: automation.id,
				organizationId: automation.organizationId,
				title: automation.name,
				...cause,
				status: refusal ? "rejected" : "dispatch_failed",
				error,
			})
			.onConflictDoNothing(runDedupTarget(cause))
			.returning({ id: automationRuns.id });
		if (!run) return { status: "conflict" };
		return {
			status: "dispatch_failed",
			runId: run.id,
			error: error ?? "",
			errorCode: null,
		};
	}

	const [stored] = await db
		.insert(automationRuns)
		.values({
			automationId: automation.id,
			organizationId: automation.organizationId,
			title: automation.name,
			...cause,
			status: "dispatching",
		})
		.onConflictDoNothing(runDedupTarget(cause))
		.returning({ id: automationRuns.id });
	const run = stored ?? (await runWithoutTurn(automation.id, cause));
	if (!run) return { status: "conflict" };

	const dispatched = () =>
		db
			.update(automationRuns)
			.set({ status: "dispatched", dispatchedAt: now })
			.where(eq(automationRuns.id, run.id));
	try {
		const event = await causeEvent(cause);
		const source = event?.provider ?? "schedule";
		const post = async () =>
			postEventMessage({
				runId: run.id,
				agentId: automation.devAgentId,
				groupId: automation.devGroupId,
				event: {
					automationId: automation.id,
					automationName: automation.name,
					source,
					title: eventTitle(event, automation.name),
					url: event?.url ?? null,
					at: (event?.receivedAt ?? now).toISOString(),
				},
				...((await threadsOn(
					deps.flags ?? turnFlags,
					automation.organizationId,
				))
					? { thread: { key: threadKey(event) } }
					: {}),
			});
		// An earlier try's message says where the run is: the flag may have changed since.
		const message =
			(stored ? null : await eventMessageOf(run.id)) ??
			(await post()) ??
			(await eventMessageOf(run.id));
		await enqueueAutomationTurn(deps, {
			agentId: automation.devAgentId,
			groupId: automation.devGroupId,
			threadId: message?.threadId ?? null,
			userId: check.ownerUserId,
			automationRunId: run.id,
			prompt: devRunPrompt({
				name: automation.name,
				instructions: automation.prompt,
				triggerKind: source,
				at: now,
				event,
				eventMessageId: message?.id,
			}),
		});
	} catch (failure) {
		if (!(failure instanceof TurnNotStarted)) {
			const message =
				failure instanceof Error ? failure.message : String(failure);
			await Promise.all([
				db
					.update(automationRuns)
					.set({ status: "dispatch_failed", error: message })
					.where(eq(automationRuns.id, run.id)),
				failRunEvent(run.id, NOT_STARTED),
			]);
			return {
				status: "dispatch_failed",
				runId: run.id,
				error: message,
				errorCode: null,
			};
		}
	}
	await dispatched();
	return { status: "dispatched", runId: run.id };
}

const sameAs = (column: PgColumn, value: string | Date | null): SQL =>
	value === null ? isNull(column) : eq(column, value);

/** A run of this cause that an earlier try stored but never gave a turn: the retry carries it on. */
async function runWithoutTurn(automationId: string, cause: RunCause) {
	const [run] = await db
		.select({ id: automationRuns.id })
		.from(automationRuns)
		.where(
			and(
				cause.eventId !== null
					? and(
							sameAs(automationRuns.triggerId, cause.triggerId),
							eq(automationRuns.eventId, cause.eventId),
						)
					: and(
							eq(automationRuns.automationId, automationId),
							sameAs(automationRuns.scheduledFor, cause.scheduledFor),
						),
				eq(automationRuns.status, "dispatching"),
				notExists(
					db
						.select({ id: chatsTurns.id })
						.from(chatsTurns)
						.where(eq(chatsTurns.automationRunId, automationRuns.id)),
				),
			),
		)
		.limit(1);
	return run;
}

async function eventMessageOf(runId: string) {
	const [message] = await db
		.select({ id: chatsMessages.id, threadId: chatsMessages.threadId })
		.from(chatsMessages)
		.where(eq(chatsMessages.automationRunId, runId));
	return message ?? null;
}
