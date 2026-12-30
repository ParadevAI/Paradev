import { useEffect, useLayoutEffect, useState } from "react";
import { AppState } from "react-native";
import { posthog } from "@/lib/posthog";
import {
	type ChatOpenProgress,
	type ChatOpenScreen,
	createChatOpenTracker,
} from "./utils/chatOpenTracker";

let openedSinceLaunch = false;

/** Captures `chat_open_timed` once for each chat the screen opens; the chat views report to the returned function. */
export function useChatOpenTelemetry({
	workspaceId,
	pressedAt,
	...screen
}: ChatOpenScreen & {
	workspaceId: string | null;
	pressedAt: number | null;
}): (progress: ChatOpenProgress) => void {
	const [{ tracker, report }] = useState(() => {
		const tracker = createChatOpenTracker({
			startedAt: pressedAt ?? Date.now(),
			pressed: pressedAt !== null,
			appStart: openedSinceLaunch ? "warm" : "cold",
			send: (event) =>
				posthog.capture("chat_open_timed", {
					workspace_id: workspaceId,
					...event,
				}),
		});
		openedSinceLaunch = true;
		return {
			tracker,
			// A list can load in the commit that switches chats, before the effect below starts the new open.
			report: (progress: ChatOpenProgress) => {
				const now = Date.now();
				queueMicrotask(() => tracker.report(progress, now));
			},
		};
	});

	useLayoutEffect(() => tracker.screen(screen, Date.now()));

	useEffect(() => {
		// The app can be ended in the background without another chance to send.
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "background") tracker.leave("background", Date.now());
		});
		return () => {
			subscription.remove();
			tracker.leave("closed", Date.now());
		};
	}, [tracker]);

	return report;
}
