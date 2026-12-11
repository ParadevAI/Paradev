import { db } from "@superset/db/client";
import { chatsAgents, chatsTurns } from "@superset/db/schema";
import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import { and, eq, inArray } from "drizzle-orm";
import { publishChats } from "../publish";
import type { TurnDeps } from "./engine";

/**
 * What a chat leaves in a Dev's folder, as the runner lays it out: the chat's
 * rules, its sessions (those that filled up under `archive/`) and the handover
 * note waiting for the next one.
 */
export const chatFiles = (groupId: string) => [
	`rules/${groupId}.md`,
	`sessions/*_${groupId}.jsonl`,
	`sessions/archive/*_${groupId}.jsonl`,
	`sessions/${groupId}.handover.md`,
];

const logged = (what: string) => (error: unknown) =>
	console.error(`[chats] cleanup: ${what}:`, error);

/** The Devs with a turn queued or running in a chat. Read before the chat's rows go. */
export async function devsAtWorkIn(groupId: string): Promise<string[]> {
	const rows = await db
		.selectDistinct({ agentId: chatsTurns.agentId })
		.from(chatsTurns)
		.where(
			and(
				eq(chatsTurns.groupId, groupId),
				inArray(chatsTurns.status, ["queued", "running"]),
			),
		);
	return rows.map((row) => row.agentId);
}

/** A deleted Dev: its box stops and its folder goes. */
export async function destroyDevs(deps: TurnDeps | null, agentIds: string[]) {
	if (!deps) return;
	await Promise.all(
		agentIds.map((agentId) =>
			deps.boxes.destroy(agentId).catch(logged(`Dev ${agentId} not destroyed`)),
		),
	);
}

/**
 * Devs that stay but are out of a chat: the chat's files leave their folders.
 * `atWork` are those that had a turn there, whose rows went with the chat, so
 * nothing would end their work or free them: their boxes stop, and the next
 * turn elsewhere wakes a fresh one.
 */
export async function releaseChat(
	deps: TurnDeps | null,
	groupId: string,
	agentIds: string[],
	atWork: string[] = [],
) {
	if (!deps) return;
	await Promise.all(
		agentIds.map(async (agentId) => {
			if (atWork.includes(agentId)) {
				await deps.boxes
					.stop(agentId)
					.catch(logged(`Dev ${agentId} not stopped`));
				await db
					.update(chatsAgents)
					.set({ status: "stopped", boxId: null })
					.where(eq(chatsAgents.id, agentId))
					.catch(logged(`Dev ${agentId} not marked stopped`));
			}
			await deps.boxes
				.removeFiles(agentId, chatFiles(groupId))
				.catch(logged(`chat ${groupId} not removed from Dev ${agentId}`));
		}),
	);
}

/**
 * Once per process, where turns run inside it: a restart loses the runs, so
 * every open turn ends saying why, and each Dev left waking or working takes
 * the state of its box (still up: idle, with its idle stop; gone: stopped).
 */
export async function recoverAfterRestart(deps: TurnDeps): Promise<number> {
	const lost = await db
		.update(chatsTurns)
		.set({
			status: "ended",
			error: "the server restarted",
			endedAt: new Date(),
		})
		.where(inArray(chatsTurns.status, ["queued", "running"]))
		.returning({
			id: chatsTurns.id,
			agentId: chatsTurns.agentId,
			groupId: chatsTurns.groupId,
		});
	for (const turn of lost) {
		publishChats(chatsGroupChannel(turn.groupId), {
			type: "turn.ended",
			devId: turn.agentId,
			groupId: turn.groupId,
			turnId: turn.id,
			error: "the server restarted",
		});
	}
	const stuck = await db
		.select({ id: chatsAgents.id })
		.from(chatsAgents)
		.where(inArray(chatsAgents.status, ["waking", "running"]));
	for (const { id } of stuck) {
		const box = await deps.boxes.status(id).catch(() => null);
		await db
			.update(chatsAgents)
			.set(
				box
					? { status: "idle", boxId: box.id, lastActiveAt: new Date() }
					: { status: "stopped", boxId: null },
			)
			.where(eq(chatsAgents.id, id));
		if (box) await deps.turnRuns.idleStop(id);
	}
	return lost.length + stuck.length;
}
