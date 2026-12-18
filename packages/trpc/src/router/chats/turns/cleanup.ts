import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsJobs,
	chatsSessions,
	chatsTurns,
} from "@superset/db/schema";
import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import { and, eq, inArray, or } from "drizzle-orm";
import { publishChats } from "../publish";
import { execIfUp } from "./box-exec";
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

/** What runs in a chat: the Devs with a turn queued or running there, the running jobs and the sessions. */
export interface ChatWork {
	devs: string[];
	jobs: { agentId: string; id: string }[];
	sessions: string[];
}

/** The chats.sessions ids of these Devs in every chat, and of every Dev in this chat. */
export async function sessionsOf(of: {
	agentIds?: string[];
	groupId?: string;
}): Promise<string[]> {
	const where = or(
		of.agentIds?.length
			? inArray(chatsSessions.agentId, of.agentIds)
			: undefined,
		of.groupId ? eq(chatsSessions.groupId, of.groupId) : undefined,
	);
	if (!where) return [];
	const rows = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(where);
	return rows.map((row) => row.id);
}

/** Deletes sessions' logs on the realtime service. A log that is not deleted is logged and left. */
async function deleteSessionLogs(deps: TurnDeps, sessionIds: string[]) {
	const fn = deps.functionTurns;
	if (!fn) return;
	await Promise.all(
		sessionIds.map((sessionId) =>
			fn
				.deleteSessionLog(sessionId)
				.catch(logged(`session log ${sessionId} not deleted`)),
		),
	);
}

/** What runs in a chat. Read before the chat's rows go. */
export async function devsAtWorkIn(groupId: string): Promise<ChatWork> {
	const [turns, jobs, sessions] = await Promise.all([
		db
			.selectDistinct({ agentId: chatsTurns.agentId })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.groupId, groupId),
					inArray(chatsTurns.status, ["queued", "running"]),
				),
			),
		db
			.select({ agentId: chatsJobs.agentId, id: chatsJobs.id })
			.from(chatsJobs)
			.where(
				and(eq(chatsJobs.groupId, groupId), eq(chatsJobs.status, "running")),
			),
		sessionsOf({ groupId }),
	]);
	return { devs: turns.map((row) => row.agentId), jobs, sessions };
}

/**
 * Ends a Dev's running jobs, all of them or `only` these: terminated in its
 * box when the box is up, and their rows closed.
 */
async function terminateJobs(deps: TurnDeps, agentId: string, only?: string[]) {
	if (only?.length === 0) return;
	const wanted = (id: string) => !only || only.includes(id);
	const exec = await execIfUp(deps, agentId);
	if (exec) {
		const { processes } = await exec.processList({ status: "running" });
		await Promise.all(
			processes
				.filter((process) => wanted(process.processId))
				.map((process) =>
					exec
						.processTerminate({
							sessionId: process.sessionId,
							processId: process.processId,
						})
						.catch(logged(`job ${process.processId} not terminated`)),
				),
		);
	}
	await db
		.update(chatsJobs)
		.set({ status: "killed", endedAt: deps.now?.() ?? new Date() })
		.where(
			and(
				eq(chatsJobs.agentId, agentId),
				eq(chatsJobs.status, "running"),
				only ? inArray(chatsJobs.id, only) : undefined,
			),
		);
}

/**
 * A deleted Dev: its jobs end, its box stops and its folder goes. `sessions`
 * are its sessions, read with `sessionsOf` before its rows went; their logs
 * are deleted.
 */
export async function destroyDevs(
	deps: TurnDeps | null,
	agentIds: string[],
	sessions: string[],
) {
	if (!deps) return;
	await Promise.all([
		deleteSessionLogs(deps, sessions),
		...agentIds.map(async (agentId) => {
			await terminateJobs(deps, agentId).catch(
				logged(`jobs of Dev ${agentId} not ended`),
			);
			await deps.boxes
				.destroy(agentId)
				.catch(logged(`Dev ${agentId} not destroyed`));
		}),
	]);
}

/**
 * Devs that stay but are out of a chat: the chat's files leave their folders,
 * and their sessions there go with their logs. Their jobs there end, read
 * first, as their rows go with the sessions. `atWork` is what ran there,
 * whose rows went with the chat, so nothing would end it: the jobs are ended,
 * the session logs deleted, and the boxes of Devs that had a turn there stop,
 * so the next turn elsewhere wakes a fresh one.
 */
export async function releaseChat(
	deps: TurnDeps | null,
	groupId: string,
	agentIds: string[],
	atWork: ChatWork = { devs: [], jobs: [], sessions: [] },
) {
	if (!deps) return;
	const running =
		agentIds.length > 0
			? await db
					.select({ agentId: chatsJobs.agentId, id: chatsJobs.id })
					.from(chatsJobs)
					.where(
						and(
							eq(chatsJobs.groupId, groupId),
							inArray(chatsJobs.agentId, agentIds),
							eq(chatsJobs.status, "running"),
						),
					)
					.catch((error: unknown) => {
						logged(`jobs of chat ${groupId} not read`)(error);
						return [];
					})
			: [];
	const jobs = [...atWork.jobs, ...running];
	const left =
		agentIds.length > 0
			? await db
					.delete(chatsSessions)
					.where(
						and(
							eq(chatsSessions.groupId, groupId),
							inArray(chatsSessions.agentId, agentIds),
						),
					)
					.returning({ id: chatsSessions.id })
					.catch((error: unknown) => {
						logged(`sessions of chat ${groupId} not deleted`)(error);
						return [];
					})
			: [];
	await Promise.all([
		deleteSessionLogs(deps, [
			...new Set([...atWork.sessions, ...left.map((row) => row.id)]),
		]),
		...agentIds.map(async (agentId) => {
			await terminateJobs(
				deps,
				agentId,
				jobs.filter((job) => job.agentId === agentId).map((job) => job.id),
			).catch(logged(`jobs of Dev ${agentId} in chat ${groupId} not ended`));
			if (atWork.devs.includes(agentId)) {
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
	]);
}

/**
 * Sessions that go on their own, not with their chat or Dev: the helpers they
 * started stop, and the helpers' sessions go with their logs.
 */
export async function endHelpersOf(
	deps: TurnDeps | null,
	parentSessionIds: string[],
) {
	if (!deps || parentSessionIds.length === 0) return;
	const helpers = await db
		.delete(chatsSessions)
		.where(inArray(chatsSessions.parentSessionId, parentSessionIds))
		.returning({ id: chatsSessions.id });
	if (helpers.length === 0) return;
	const ids = helpers.map((helper) => helper.id);
	await Promise.all([
		db
			.update(chatsJobs)
			.set({ status: "killed", endedAt: deps.now?.() ?? new Date() })
			.where(
				and(
					inArray(chatsJobs.id, ids),
					eq(chatsJobs.kind, "helper"),
					eq(chatsJobs.status, "running"),
				),
			)
			.catch(logged("helpers not ended")),
		deleteSessionLogs(deps, ids),
	]);
}

/**
 * Once per process, where turns run inside it: a restart loses the runs, so
 * every open turn ends saying why, helpers that worked are lost, and each Dev
 * left waking or working takes the state of its box (still up: idle, with its
 * idle stop; gone: stopped).
 */
export async function recoverAfterRestart(deps: TurnDeps): Promise<number> {
	await db
		.update(chatsJobs)
		.set({ status: "lost", endedAt: new Date() })
		.where(and(eq(chatsJobs.kind, "helper"), eq(chatsJobs.status, "running")));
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
