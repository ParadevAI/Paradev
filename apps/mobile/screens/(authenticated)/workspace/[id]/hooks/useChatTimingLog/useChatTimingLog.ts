import { useContext, useLayoutEffect, useRef } from "react";
import { LoadClockContext } from "../useLoadClock";

/** Development builds log `[chat-timing]` lines, in ms after the screen opened, to place a slow chat open in a recording. */
function logChatTiming(label: string, openedAt: number | null) {
	const now = Date.now();
	const since = openedAt === null ? "" : ` +${now - openedAt}ms`;
	console.log(`[chat-timing] ${label} at=${now}${since}`);
}

export function useScreenCommitLog(openedAt: number) {
	const logged = useRef(false);
	useLayoutEffect(() => {
		if (!__DEV__ || logged.current) return;
		logged.current = true;
		logChatTiming(`screen opened=${openedAt} committed`, openedAt);
	}, [openedAt]);
}

export function useTranscriptCommitLog(view: string, rows: number) {
	const openedAt = useContext(LoadClockContext);
	const logged = useRef(false);
	useLayoutEffect(() => {
		if (!__DEV__ || logged.current || rows === 0) return;
		logged.current = true;
		logChatTiming(`transcript ${view} rows=${rows} committed`, openedAt);
	}, [view, rows, openedAt]);
}
