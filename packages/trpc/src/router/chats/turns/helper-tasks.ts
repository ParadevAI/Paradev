import { db } from "@superset/db/client";
import { chatsHelpers, chatsSessions } from "@superset/db/schema";
import type {
	BackgroundHost,
	TaskRecord,
	TaskStatus,
} from "@superset/dev-runtime/background";
import { and, count, desc, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { BackgroundScope } from "./background-host";
import type { TurnDeps } from "./engine";
import { type HelperRow, helperSessionsOf, runningHelpers } from "./helpers";

/** The chat's helpers a list shows. */
const LISTED = 30;

export function helperStatusOf(
	row: Pick<HelperRow, "status" | "stopReason">,
): TaskStatus {
	if (row.status === "running") return "running";
	if (row.stopReason === "stopped") return "stopped";
	if (row.stopReason === "lost") return "lost";
	return row.stopReason === "completed" ? "completed" : "failed";
}

/** A helper as the Dev's tools see it. */
export function helperRecord(
	row: HelperRow,
	parentSessionId: string | null,
): TaskRecord {
	return {
		id: row.sessionId,
		...(row.name ? { name: row.name } : {}),
		kind: "agent",
		sessionId: parentSessionId ?? "",
		description: row.description,
		agentType: row.type,
		background: row.waitingTurnId === null,
		status: helperStatusOf(row),
		startedAt: row.startedAt.toISOString(),
		...(row.endedAt ? { endedAt: row.endedAt.toISOString() } : {}),
	};
}

type HelperTasks = Pick<BackgroundHost, "stop" | "get" | "inChat"> & {
	running(): Promise<number>;
};

/** The Dev's helpers in a chat, by id or name. Stopping one ends it with no notice; its run finds it gone. */
export function helperTasks(
	deps: Pick<TurnDeps, "now">,
	scope: BackgroundScope,
): HelperTasks {
	const inChat = inArray(
		chatsHelpers.sessionId,
		helperSessionsOf(scope.agentId, scope.groupId),
	);
	const listed = (where?: SQL) =>
		db
			.select({ row: chatsHelpers, parent: chatsSessions.parentSessionId })
			.from(chatsHelpers)
			.innerJoin(chatsSessions, eq(chatsSessions.id, chatsHelpers.sessionId))
			.where(and(inChat, where))
			.orderBy(desc(chatsHelpers.startedAt));
	const find = async (ref: string) => {
		const key = ref.trim();
		const [found] = await listed(
			or(
				sql`${chatsHelpers.sessionId}::text = ${key}`,
				eq(chatsHelpers.name, key),
			),
		).limit(1);
		return found;
	};
	return {
		async get(ref) {
			const found = await find(ref);
			return found ? helperRecord(found.row, found.parent) : undefined;
		},
		async stop(ref) {
			const found = await find(ref);
			if (!found || found.row.status !== "running") return undefined;
			const stopped = await db
				.update(chatsHelpers)
				.set({
					status: "ended",
					stopReason: "stopped",
					endedAt: deps.now?.() ?? new Date(),
				})
				.where(
					and(
						eq(chatsHelpers.sessionId, found.row.sessionId),
						eq(chatsHelpers.status, "running"),
					),
				)
				.returning({ id: chatsHelpers.sessionId });
			return stopped.length > 0 ? {} : undefined;
		},
		async inChat() {
			const rows = await listed().limit(LISTED);
			return rows.map(({ row, parent }) => helperRecord(row, parent));
		},
		async running() {
			const [found] = await db
				.select({ n: count() })
				.from(chatsHelpers)
				.where(runningHelpers(scope.agentId));
			return found?.n ?? 0;
		},
	};
}

/** The Dev's background work in a chat: its commands and monitors, and its helpers. */
export function withHelpers(
	jobs: BackgroundHost,
	helpers: HelperTasks,
): BackgroundHost {
	return {
		start: (record) => jobs.start(record),
		async stop(id) {
			return (await helpers.get(id)) ? helpers.stop(id) : jobs.stop(id);
		},
		async get(ref) {
			return (await helpers.get(ref)) ?? jobs.get(ref);
		},
		async inChat() {
			const [own, ran] = await Promise.all([helpers.inChat(), jobs.inChat()]);
			return [...own, ...ran]
				.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
				.slice(0, LISTED);
		},
		running: (kind) =>
			kind === "agent" ? helpers.running() : jobs.running(kind),
	};
}
