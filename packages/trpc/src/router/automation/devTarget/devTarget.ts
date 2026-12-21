import { db } from "@superset/db/client";
import {
	automationRuns,
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	members,
} from "@superset/db/schema";
import { findOrgMembership } from "@superset/db/utils";
import { and, eq } from "drizzle-orm";
import { posthog } from "../../../lib/analytics";
import { organizationFlagEnabled } from "../../../lib/feature-flags";
import { failRunEvent, postEventMessage } from "../../chats/eventMessages";
import {
	enqueueAutomationTurn,
	type TurnDeps,
	TurnNotStarted,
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

export type DevTargetCheck =
	| { ok: true; organizationId: string }
	| {
			ok: false;
			code: "NOT_FOUND" | "FORBIDDEN" | "PRECONDITION_FAILED";
			message: string;
	  };

const refuse = (
	code: "NOT_FOUND" | "FORBIDDEN" | "PRECONDITION_FAILED",
	message: string,
): DevTargetCheck => ({ ok: false, code, message });

/** A member of the chat who is still in its organization. */
async function inChat(userId: string, groupId: string): Promise<boolean> {
	const [row] = await db
		.select({ userId: chatsGroupMembers.userId })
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
	return Boolean(row);
}

/** Whether the person may use the Dev in automations: a person's own Dev only its owner, a group's Dev a member of that group. */
export async function checkDevAccess(
	userId: string,
	devAgentId: string,
): Promise<DevTargetCheck> {
	const [dev] = await db
		.select({
			organizationId: chatsAgents.organizationId,
			ownerUserId: chatsAgents.ownerUserId,
			groupId: chatsAgents.groupId,
		})
		.from(chatsAgents)
		.where(eq(chatsAgents.id, devAgentId));
	if (!dev) return refuse("NOT_FOUND", "Dev not found");
	if (dev.ownerUserId !== null) {
		const owns =
			dev.ownerUserId === userId &&
			(await findOrgMembership({
				userId,
				organizationId: dev.organizationId,
			}));
		return owns
			? { ok: true, organizationId: dev.organizationId }
			: refuse("FORBIDDEN", "Only its owner can use this Dev in automations");
	}
	return dev.groupId && (await inChat(userId, dev.groupId))
		? { ok: true, organizationId: dev.organizationId }
		: refuse(
				"FORBIDDEN",
				"Only a member of its group can use this Dev in automations",
			);
}

/**
 * Whether the person may point an automation at the Dev in the chat: access
 * to the Dev, the Dev and the person both in the chat, and the Dev's
 * organization running Devs outside their box. Checked when an automation is
 * saved and again at each of its runs.
 */
export async function checkDevTarget(
	userId: string,
	target: DevTarget,
	flags: Flags = posthog,
): Promise<DevTargetCheck> {
	const access = await checkDevAccess(userId, target.devAgentId);
	if (!access.ok) return access;
	const [chat] = await db
		.select({ groupId: chatsGroupAgents.groupId })
		.from(chatsGroupAgents)
		.innerJoin(chatsGroups, eq(chatsGroups.id, chatsGroupAgents.groupId))
		.where(
			and(
				eq(chatsGroupAgents.groupId, target.devGroupId),
				eq(chatsGroupAgents.agentId, target.devAgentId),
				eq(chatsGroups.organizationId, access.organizationId),
			),
		)
		.limit(1);
	if (!chat || !(await inChat(userId, target.devGroupId))) {
		return refuse("NOT_FOUND", "The Dev is not in that chat");
	}
	if (
		!(await organizationFlagEnabled(
			flags,
			LOOP_OUTSIDE_FLAG,
			access.organizationId,
		))
	) {
		return refuse(
			"PRECONDITION_FAILED",
			`Automations cannot run Devs in this organization yet: it needs the ${LOOP_OUTSIDE_FLAG} feature on`,
		);
	}
	return access;
}

/**
 * One run of an automation that targets a Dev: a turn for the Dev in its
 * chat, linked to the run. The run's author must still have access to the
 * Dev, or the run is rejected. A repeated cause finds its run and does nothing.
 */
export async function dispatchToDev(
	automation: DispatchableAutomation & DevTarget,
	cause: RunCause,
	deps: TurnDeps | null = chatsTurnRuntime(),
	now = new Date(),
): Promise<DispatchOutcome> {
	const check = await checkDevTarget(
		automation.ownerUserId,
		automation,
		deps?.flags ?? posthog,
	);
	const refusal = !check.ok
		? check.message
		: check.organizationId !== automation.organizationId
			? "The Dev is not in this automation's organization"
			: null;
	const error = refusal ?? (deps ? null : "Devs do not run here");
	if (error !== null || !deps) {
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

	const [run] = await db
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
	if (!run) return { status: "conflict" };

	const dispatched = () =>
		db
			.update(automationRuns)
			.set({ status: "dispatched", dispatchedAt: now })
			.where(eq(automationRuns.id, run.id));
	try {
		const event = await causeEvent(cause);
		const source = event?.provider ?? "schedule";
		const posted = await postEventMessage({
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
		});
		await enqueueAutomationTurn(deps, {
			agentId: automation.devAgentId,
			groupId: automation.devGroupId,
			userId: automation.ownerUserId,
			automationRunId: run.id,
			prompt: devRunPrompt({
				name: automation.name,
				instructions: automation.prompt,
				triggerKind: source,
				at: now,
				event,
				eventMessageId: posted?.id ?? null,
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
