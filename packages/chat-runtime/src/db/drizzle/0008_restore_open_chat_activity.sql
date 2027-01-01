WITH open_chats AS (
	SELECT session_id, terminal_id, epoch,
		row_number() OVER (PARTITION BY terminal_id ORDER BY updated_at DESC, rowid DESC) AS position
	FROM chat_sessions_local
	WHERE terminal_id IS NOT NULL AND (closed_at IS NULL OR closed_at = 0)
),
last_turns AS (
	SELECT c.session_id, c.terminal_id, j.ts,
		json_extract(j.event_json, '$.turn.status') AS status,
		json_extract(j.event_json, '$.turn.error.kind') AS error_kind,
		json_extract(j.event_json, '$.turn.startedAtMs') AS started_at
	FROM open_chats c
	JOIN chat_journal j ON j.rowid = (
		SELECT rowid FROM chat_journal
		WHERE session_id = c.session_id AND epoch = c.epoch
			AND CASE WHEN json_valid(event_json) THEN json_extract(event_json, '$.type') = 'turn' ELSE 0 END
		ORDER BY seq DESC LIMIT 1
	)
	WHERE c.position = 1
)
INSERT INTO chat_agent_activity (session_id, terminal_id, started_at, event_type, event_at)
SELECT session_id, terminal_id, coalesce(started_at, ts),
	CASE WHEN status = 'failed' THEN 'Failed' ELSE 'Stop' END, ts
FROM last_turns
WHERE status IN ('completed', 'failed') OR (status = 'interrupted' AND error_kind = 'host_stopped');
