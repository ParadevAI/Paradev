import { clearsGoal } from "@superset/chat/core";
import {
	type GoalAction,
	goalActionSchema,
	type SessionGoal,
	sessionGoalSchema,
} from "@superset/chat/protocol";
import { z } from "zod";

export const ACP_GOAL_METHOD = "_session/goal";

/** Stands in for the async task id Codex does not give the turns it starts for a goal. */
export const GOAL_TURN_TASK_ID = "goal-turn";

const goalSnapshotSchema = z.looseObject({
	objective: z.string().min(1),
	status: sessionGoalSchema.shape.status,
	updatedAt: z.number().nullish(),
});
type GoalSnapshot = z.infer<typeof goalSnapshotSchema>;

const goalUpdateSchema = z.looseObject({
	_meta: z.looseObject({
		jetbrains: z.looseObject({
			air: z.looseObject({ goal: goalSnapshotSchema.nullable() }),
		}),
	}),
});

const goalCapabilitySchema = z.looseObject({
	_meta: z.looseObject({
		jetbrains: z.looseObject({
			air: z.looseObject({
				goal: z.looseObject({ actions: z.array(z.string()) }),
			}),
		}),
	}),
});

const threadStatusSchema = z.looseObject({
	_meta: z.looseObject({
		codex: z.looseObject({
			threadStatus: z.looseObject({ type: z.string() }),
		}),
	}),
});

export type ThreadActivity = "working" | "failed" | "idle";

/** What Codex says its thread is doing; undefined when `raw` does not say. */
export function readThreadActivity(raw: unknown): ThreadActivity | undefined {
	const parsed = threadStatusSchema.safeParse(raw);
	if (!parsed.success) return undefined;
	switch (parsed.data._meta.codex.threadStatus.type) {
		case "active":
			return "working";
		case "systemError":
			return "failed";
		default:
			return "idle";
	}
}

/**
 * The goal an agent is pursuing, from the snapshots it publishes. Codex stamps
 * each one with `updatedAt` and reports every change. Claude does not: it says
 * nothing when a goal is met, and reports no goal when a turn is stopped
 * although its CLI keeps the goal for the next prompt.
 */
export class AgentGoal {
	private actions: GoalAction[] = [];
	private current: SessionGoal | undefined;
	private reportsChanges = false;

	constructor(
		private readonly publish: (goal: SessionGoal | undefined) => void,
	) {}

	get active(): boolean {
		return this.current?.status === "active";
	}

	get objective(): string | undefined {
		return this.current?.objective;
	}

	allows(action: GoalAction): boolean {
		return this.current !== undefined && this.actions.includes(action);
	}

	readCapability(initialized: unknown): void {
		const parsed = goalCapabilitySchema.safeParse(initialized);
		if (!parsed.success) return;
		this.actions = goalActionSchema.options.filter((action) =>
			parsed.data._meta.jetbrains.air.goal.actions.includes(action),
		);
	}

	handleUpdate(raw: unknown, { stopping }: { stopping: boolean }): void {
		const parsed = goalUpdateSchema.safeParse(raw);
		if (!parsed.success) return;
		const snapshot = parsed.data._meta.jetbrains.air.goal;
		if (snapshot) this.reportsChanges = snapshot.updatedAt != null;
		if (stopping && !this.reportsChanges) return;
		// The Claude adapter publishes "/goal stop" as a goal named "stop".
		const cleared = snapshot !== null && clearsGoal(snapshot.objective);
		this.set(cleared ? null : snapshot);
	}

	/** `pursued` is false for a turn that could not have met the goal. */
	turnEnded({ pursued }: { pursued: boolean }): void {
		if (pursued && !this.reportsChanges) this.clear();
	}

	clear(): void {
		this.set(null);
	}

	private set(snapshot: GoalSnapshot | null): void {
		if (!snapshot && !this.current) return;
		this.current = snapshot
			? {
					objective: snapshot.objective,
					status: snapshot.status,
					actions: this.actions,
				}
			: undefined;
		this.publish(this.current);
	}
}
