import { db } from "@superset/db/client";
import { chatsJobs } from "@superset/db/schema";
import type { BoxHost } from "@superset/dev-runtime/boxHost";
import { eq } from "drizzle-orm";
import { execIfUp } from "./box-exec";
import type { TurnDeps } from "./engine";
import { openRow } from "./sessions";

/**
 * Stops the processes a session runs in the box, except its background jobs:
 * what a replaced turn's tools still run. Returns the processes it stopped.
 */
export async function stopForegroundProcesses(
	box: Pick<BoxHost, "processList" | "processTerminate">,
	sessionId: string,
	background: ReadonlySet<string>,
): Promise<string[]> {
	const { processes } = await box.processList({
		sessionId,
		status: "running",
	});
	const foreground = processes
		.filter(
			(process) =>
				process.sessionId === sessionId &&
				process.status === "running" &&
				!background.has(process.processId),
		)
		.map((process) => process.processId);
	await Promise.all(
		foreground.map((processId) =>
			box.processTerminate({ sessionId, processId }),
		),
	);
	return foreground;
}

/**
 * A newer message replaced a running function turn: its foreground commands
 * stop in the box, as a box turn's runner cancels its session. A box that is
 * not up is not started.
 */
export async function stopFunctionTurnProcesses(
	deps: TurnDeps,
	turn: { agentId: string; groupId: string },
): Promise<void> {
	const session = await openRow(turn.agentId, turn.groupId);
	if (!session) return;
	const box = await execIfUp(deps, turn.agentId);
	if (!box) return;
	const jobs = await db
		.select({ id: chatsJobs.id })
		.from(chatsJobs)
		.where(eq(chatsJobs.agentId, turn.agentId));
	await stopForegroundProcesses(
		box,
		session.id,
		new Set(jobs.map((job) => job.id)),
	);
}
