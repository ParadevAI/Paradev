import { sessionGoalSchema } from "@superset/chat/protocol";
import type { ChatDb } from "@superset/chat-runtime";
import { sql } from "drizzle-orm";
import type { TerminalAgentBinding } from "../terminal-agents";
import { agentIdForHarness, startsNextTurnItself } from "./chatAgentBridge";

type Chat = {
	sessionId: string;
	terminalId: string;
	workspaceId: string;
	harness: string;
	agentSessionId: string | null;
	epoch: string;
	status: string;
};

// Seek back to the last active session, then forward to its first idle event.
// Replayed history and later title changes can both write idle events.
export function readChatActivity(
	db: ChatDb | undefined,
	onlySessionId?: string,
): TerminalAgentBinding[] {
	if (!db) return [];
	const chats = db.all<Chat>(sql`
		SELECT session_id AS sessionId, terminal_id AS terminalId, scope_id AS workspaceId,
			harness, harness_session_id AS agentSessionId, epoch, status
		FROM chat_sessions_local
		WHERE terminal_id IS NOT NULL AND (closed_at IS NULL OR closed_at = 0)
		${onlySessionId ? sql`AND session_id = ${onlySessionId}` : sql.empty()}
		ORDER BY updated_at DESC, rowid DESC`);
	const bindings: TerminalAgentBinding[] = [];
	const seen = new Set<string>();
	for (const chat of chats) {
		const { sessionId, terminalId, workspaceId, harness, agentSessionId } =
			chat;
		if (seen.has(terminalId)) continue;
		// A replacement opens its journal before the adapter can fail to start.
		if (!onlySessionId && chat.status === "starting") continue;
		seen.add(terminalId);
		const agentId = agentIdForHarness(harness);
		if (!agentId) continue;
		const result = lastResult(db, chat);
		if (!result) continue;
		bindings.push({
			terminalId,
			workspaceId,
			agentId,
			chatSessionId: sessionId,
			agentSessionId: agentSessionId ?? undefined,
			...result,
		});
	}
	return bindings;
}

type Journal = Pick<Chat, "sessionId" | "epoch">;

function lastActive(db: ChatDb, { sessionId, epoch }: Journal) {
	return db.all<{ seq: number; ts: number; status: string }>(sql`
			SELECT seq, ts, json_extract(event_json,'$.session.status') AS status
			FROM chat_journal AS current WHERE session_id = ${sessionId} AND epoch = ${epoch}
				AND CASE WHEN json_valid(event_json) THEN
					status = 'running' OR
					(status = 'dead' AND (
						SELECT json_extract(prev.event_json,'$.session.status')
						FROM chat_journal AS prev
						WHERE prev.session_id = current.session_id AND prev.epoch = current.epoch
							AND prev.seq < current.seq AND CASE WHEN json_valid(prev.event_json) THEN
								json_extract(prev.event_json,'$.session.status') IS NOT NULL
							END
						ORDER BY prev.seq DESC LIMIT 1
					) IS NOT 'dead') OR
					(status = 'awaiting_input' AND NOT coalesce(json_extract(event_json,'$.session.awaitingOptionalInput'),0))
				END
			ORDER BY seq DESC LIMIT 1`)[0];
}

// A replacement may replay a conversation into a new journal without running a turn.
function lastResult(db: ChatDb, chat: Chat) {
	let source: Journal = chat;
	let activity = lastActive(db, source);
	if (!activity && chat.agentSessionId) {
		const previous = db.all<Journal & { userClosed: number }>(sql`
			SELECT session_id AS sessionId, epoch, closed_by_user AS userClosed
			FROM chat_sessions_local
			WHERE scope_id = ${chat.workspaceId} AND terminal_id = ${chat.terminalId}
				AND harness = ${chat.harness} AND harness_session_id = ${chat.agentSessionId}
				AND closed_at > 0
			ORDER BY closed_at DESC, rowid DESC`);
		for (const prior of previous) {
			if (prior.userClosed) break;
			source = prior;
			activity = lastActive(db, source);
			if (activity) break;
		}
	}
	if (!activity) return;
	const { sessionId, epoch } = source;
	if (activity.status === "dead")
		return {
			startedAt: activity.ts,
			lastEventAt: activity.ts,
			lastEventType: "Failed",
		};
	const endings = db.all<{ seq: number; ts: number; goal: string | null }>(sql`
		SELECT seq, ts, CASE WHEN json_type(event_json,'$.session.goal') = 'object'
			THEN json_extract(event_json,'$.session.goal') END AS goal
		FROM chat_journal WHERE session_id = ${sessionId} AND epoch = ${epoch}
			AND seq > ${activity.seq} AND CASE WHEN json_valid(event_json) THEN
				json_extract(event_json,'$.session.status') IN ('idle','awaiting_input')
			END
		ORDER BY seq`);
	for (const end of endings) {
		const turn = db.all<{ status: string; kind: string | null }>(sql`
			SELECT json_extract(event_json,'$.turn.status') AS status,
				json_extract(event_json,'$.turn.error.kind') AS kind
			FROM chat_journal WHERE session_id = ${sessionId} AND epoch = ${epoch}
				AND seq < ${end.seq}
				AND CASE WHEN json_valid(event_json) THEN
					json_extract(event_json,'$.type') = 'turn'
					OR json_extract(event_json,'$.session.status') IN ('idle','starting','dead')
				END
			ORDER BY seq DESC LIMIT 1`)[0];
		if (turn?.status === "interrupted" && turn.kind !== "host_stopped") return;
		const failed = turn?.status === "failed";
		if (
			!failed &&
			end.goal &&
			startsNextTurnItself(
				sessionGoalSchema.safeParse(JSON.parse(end.goal)).data,
			)
		)
			continue;
		return {
			startedAt: activity.ts,
			lastEventAt: end.ts,
			lastEventType: failed ? "Failed" : "Stop",
		};
	}
}
