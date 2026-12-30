import {
	displayText,
	type OutboxEntry,
	type SessionSnapshot,
	type TurnGroup,
} from "@superset/chat/core";
import { type RequestItemBodies, useTimeline } from "@superset/chat/react";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChatActivityStore } from "../../stores/chatActivityStore";
import {
	type ChatRow,
	chatRows,
	groupActivity,
	groupPositions,
	lastReplyKeys,
} from "../../utils/chatRows";
import { type TextRow, withRowText } from "./utils/withRowText";

function activityTexts(
	activity: ChatRow[],
	snapshot: SessionSnapshot,
): Record<string, string> {
	return Object.fromEntries(
		activity.flatMap((row) =>
			row.kind === "item" &&
			(row.item.kind === "reasoning" || row.item.kind === "agent_message")
				? [[row.item.id, displayText(snapshot, row.item.id)]]
				: [],
		),
	);
}

export interface ChatTranscript {
	groups: TurnGroup[];
	textRows: TextRow[];
	positions: ReturnType<typeof groupPositions>;
	replyEnds: Set<string>;
	openActivity: (key: string) => void;
}

export function useChatTranscript(
	snapshot: SessionSnapshot,
	outbox: readonly OutboxEntry[],
	workspaceId: string,
	live: boolean,
	requestItemBodies: RequestItemBodies | null = null,
): ChatTranscript {
	const groups = useTimeline(snapshot);
	const awaitingBackground = snapshot.session?.awaitingBackground === true;
	const rows = useMemo(
		() => groupActivity(chatRows(groups, outbox, { awaitingBackground, live })),
		[groups, outbox, awaitingBackground, live],
	);
	const [textRowCache] = useState(() => new WeakMap<ChatRow, TextRow>());
	const textRows = useMemo(
		() =>
			withRowText(
				rows,
				(row) =>
					row.kind === "item" &&
					(row.item.kind === "agent_message" || row.item.kind === "reasoning")
						? displayText(snapshot, row.item.id)
						: "",
				textRowCache,
			),
		[rows, snapshot, textRowCache],
	);
	const positions = useMemo(() => groupPositions(rows), [rows]);
	const replyEnds = useMemo(() => lastReplyKeys(rows), [rows]);

	const router = useRouter();
	const latest = useRef({ rows, snapshot, requestItemBodies });
	latest.current = { rows, snapshot, requestItemBodies };
	const openActivity = useCallback(
		(key: string) => {
			const { rows: current, snapshot: shown } = latest.current;
			const row = current.find((candidate) => candidate.key === key);
			if (row?.kind !== "activity") return;
			useChatActivityStore
				.getState()
				.open(
					key,
					row.rows,
					activityTexts(row.rows, shown),
					latest.current.requestItemBodies,
				);
			router.push(`/(authenticated)/workspace/${workspaceId}/activity`);
		},
		[router, workspaceId],
	);
	const openActivityKey = useChatActivityStore((state) => state.openKey);
	useEffect(() => {
		if (!openActivityKey) return;
		const row = rows.find((candidate) => candidate.key === openActivityKey);
		if (row?.kind !== "activity") return;
		useChatActivityStore
			.getState()
			.publish(row.rows, activityTexts(row.rows, snapshot), requestItemBodies);
	}, [openActivityKey, rows, snapshot, requestItemBodies]);

	return { groups, textRows, positions, replyEnds, openActivity };
}
