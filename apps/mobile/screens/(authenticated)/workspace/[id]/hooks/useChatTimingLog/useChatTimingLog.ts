import Constants from "expo-constants";
import { useCallback, useContext, useLayoutEffect, useRef } from "react";
import { LoadClockContext } from "../useLoadClock";
import { chatTimingUrl } from "./utils/chatTimingUrl";

/** Development builds log `[chat-timing]` lines, in ms after the screen opened, and send each to the dev server, to place a slow chat open in a recording. */
export function logChatTiming(label: string, openedAt: number | null) {
	const now = Date.now();
	const ms = openedAt === null ? null : now - openedAt;
	console.log(
		`[chat-timing] ${label} at=${now}${ms === null ? "" : ` +${ms}ms`}`,
	);
	void fetch(
		chatTimingUrl({
			hostUri: Constants.expoConfig?.hostUri,
			label,
			at: now,
			ms,
		}),
	).catch(() => {});
}

export function useScreenCommitLog(openedAt: number) {
	const logged = useRef(false);
	useLayoutEffect(() => {
		if (!__DEV__ || logged.current) return;
		logged.current = true;
		logChatTiming(`screen opened=${openedAt} committed`, openedAt);
	}, [openedAt]);
}

/** A chat list's own milestones, from its first size to its first native scroll; none outside development builds. */
export function useListTimingLog(
	view: string,
): ((event: string) => void) | undefined {
	const openedAt = useContext(LoadClockContext);
	const log = useCallback(
		(event: string) => logChatTiming(`list ${view} ${event}`, openedAt),
		[view, openedAt],
	);
	return __DEV__ ? log : undefined;
}

/** The handler for a list's first load: its rows are drawn. */
export function useRowsDrawnLog(view: string, rows: number) {
	const openedAt = useContext(LoadClockContext);
	const logged = useRef(false);
	return useCallback(() => {
		if (!__DEV__ || logged.current) return;
		logged.current = true;
		logChatTiming(`rows ${view} rows=${rows} drawn`, openedAt);
	}, [view, rows, openedAt]);
}

/** The commit of a chat's first rows, then when the JS thread is next free and the next frame starts. */
export function useTranscriptCommitLog(view: string, rows: number) {
	const openedAt = useContext(LoadClockContext);
	const logged = useRef(false);
	useLayoutEffect(() => {
		if (!__DEV__ || logged.current || rows === 0) return;
		logged.current = true;
		logChatTiming(`transcript ${view} rows=${rows} committed`, openedAt);
		setTimeout(() => logChatTiming(`transcript ${view} js free`, openedAt), 0);
		requestAnimationFrame(() =>
			logChatTiming(`transcript ${view} next frame`, openedAt),
		);
	}, [view, rows, openedAt]);
}

/** A screen state each time it changes: the commit, then for `frames` the next frame. */
export function useStateChangeLog(
	label: string,
	value: string,
	frames = false,
) {
	useLayoutEffect(() => {
		if (!__DEV__) return;
		logChatTiming(`${label} ${value} committed`, null);
		if (frames)
			requestAnimationFrame(() =>
				logChatTiming(`${label} ${value} next frame`, null),
			);
	}, [label, value, frames]);
}
