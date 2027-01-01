import {
	chatAgentActivity as activity,
	type ChatDb,
	chatSessionsLocal as sessions,
} from "@superset/chat-runtime";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import type { TerminalAgentBinding } from "../terminal-agents";
import { agentIdForHarness } from "./chatAgentBridge";

export class ChatAgentActivity {
	constructor(private readonly database: () => ChatDb | undefined) {}

	save(binding: TerminalAgentBinding): void {
		const db = this.database();
		if (!db || !binding.chatSessionId) return;
		db.run(sql`INSERT OR REPLACE INTO ${activity}
			(session_id, terminal_id, started_at, event_type, event_at)
			VALUES (${binding.chatSessionId}, ${binding.terminalId}, ${binding.startedAt},
				${binding.lastEventType}, ${binding.lastEventAt})`);
	}

	list(workspaceId?: string, terminalId?: string): TerminalAgentBinding[] {
		const db = this.database();
		if (!db) return [];
		const rows = db
			.select({
				terminalId: activity.terminalId,
				chatSessionId: activity.sessionId,
				workspaceId: sessions.scopeId,
				harness: sessions.harness,
				agentSessionId: sessions.harnessSessionId,
				startedAt: activity.startedAt,
				lastEventAt: activity.eventAt,
				eventType: activity.eventType,
			})
			.from(activity)
			.innerJoin(sessions, eq(activity.sessionId, sessions.sessionId))
			.where(
				and(
					or(isNull(sessions.closedAt), eq(sessions.closedAt, 0)),
					workspaceId !== undefined
						? eq(sessions.scopeId, workspaceId)
						: undefined,
					terminalId !== undefined
						? eq(activity.terminalId, terminalId)
						: undefined,
				),
			)
			.all();
		return rows.flatMap(({ harness, agentSessionId, eventType, ...row }) => {
			const agentId = agentIdForHarness(harness);
			if (!agentId || eventType === "Attached") return [];
			// The journal settles interrupted turns and expires their approvals on restart.
			return [
				{
					...row,
					agentId,
					agentSessionId: agentSessionId ?? undefined,
					lastEventType: eventType === "Failed" ? "Failed" : "Stop",
				},
			];
		});
	}
}
