import { db } from "@superset/db/client";
import { chatsJobs } from "@superset/db/schema";
import { eq } from "drizzle-orm";
import type { Place } from "../threads/place";
import { boxClientIfUp } from "./box-exec";
import type { TurnDeps } from "./engine";
import { openRow } from "./sessions";

/**
 * A newer message replaced a running function turn: its foreground commands
 * stop in the box, as a box turn's runner cancels its session. Its background
 * jobs go on. A box that is not up is not started. Returns the commands it
 * stopped.
 */
export async function stopFunctionTurnProcesses(
	deps: TurnDeps,
	turn: { agentId: string } & Place,
): Promise<string[]> {
	const session = await openRow(turn.agentId, turn);
	if (!session) return [];
	const box = await boxClientIfUp(deps, turn.agentId);
	if (!box) return [];
	const jobs = await db
		.select({ id: chatsJobs.id })
		.from(chatsJobs)
		.where(eq(chatsJobs.agentId, turn.agentId));
	return box.stopSession({
		sessionId: session.id,
		except: jobs.map((job) => job.id),
	});
}
