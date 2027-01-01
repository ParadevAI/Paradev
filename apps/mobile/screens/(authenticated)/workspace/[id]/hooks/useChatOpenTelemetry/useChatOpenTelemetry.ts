import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { AppState } from "react-native";
import { posthog } from "@/lib/posthog";
import type { LoadClock } from "../useLoadClock";
import {
	type ChatOpenProgress,
	type ChatOpenScreen,
	createChatOpenTracker,
} from "./utils/chatOpenTracker";

let timedSinceLaunch = false;

/** Captures `chat_open_timed` once for each chat the screen opens; the chat views report to the returned function. */
export function useChatOpenTelemetry({
	workspaceId,
	clock,
	sessionId,
	kind,
	listed,
	creating,
	home,
	cloudStatus,
	boxAnswered,
}: ChatOpenScreen & {
	workspaceId: string | null;
	clock: LoadClock;
}): (progress: ChatOpenProgress) => void {
	const [tracker] = useState(() =>
		createChatOpenTracker((event) => {
			posthog.capture("chat_open_timed", {
				workspace_id: workspaceId,
				first_open_since_launch: !timedSinceLaunch,
				...event,
			});
			timedSinceLaunch = true;
		}),
	);

	useLayoutEffect(() => {
		tracker.screen(
			clock,
			{ sessionId, kind, listed, creating, home, cloudStatus, boxAnswered },
			performance.now(),
		);
	}, [
		tracker,
		clock,
		sessionId,
		kind,
		listed,
		creating,
		home,
		cloudStatus,
		boxAnswered,
	]);

	useEffect(() => {
		// The app can be ended in the background without another chance to send.
		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "background")
				tracker.leave("background", performance.now());
		});
		return () => {
			subscription.remove();
			tracker.leave("closed", performance.now());
		};
	}, [tracker]);

	return useCallback(
		(progress) => tracker.report(clock, progress, performance.now()),
		[tracker, clock],
	);
}
