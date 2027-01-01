import { useLingui } from "@lingui/react/macro";
import { useChatSession } from "@superset/chat/react";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect } from "react";
import { Alert } from "react-native";
import type { ChatHost } from "@/lib/chat";
import { useMinuteClock } from "@/screens/(authenticated)/hooks/useMinuteClock";
import { HostReadState } from "../../../components/HostReadState";
import { useChatClient } from "../../../hooks/useChatClient";
import { useRunningWork } from "../../../hooks/useRunningWork";
import { RunningTasks } from "../RunningTasks";

const DELTAS = ["background"] as const;

/** One chat's running tasks, from the chat's own session. Closes the sheet when the last one ends. */
export function SessionRunningTasks({
	sessionId,
	host,
	hostUrl,
}: {
	sessionId: string;
	host: ChatHost;
	hostUrl: string;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const focused = useIsFocused();
	const now = useMinuteClock(true);
	const client = useChatClient({ sessionId, host, hostUrl });
	const chat = useChatSession({ client, deltas: DELTAS });
	const { tasks } = useRunningWork(chat.snapshot);

	const answered = chat.status === "ready";
	const loaded = answered && chat.history === "loaded";
	const failed =
		chat.history === "failed" ||
		(chat.status === "loading" && chat.connection === "closed");
	const finished = loaded && tasks.length === 0;
	useEffect(() => {
		if (finished && focused && router.canGoBack()) router.back();
	}, [finished, focused, router]);

	const stop = (taskId: string) =>
		chat
			.stopBackgroundTask(taskId)
			.then((stopped) => {
				if (!stopped) throw new Error("the agent did not stop the task");
			})
			.catch((error: unknown) => {
				console.warn("[SessionRunningTasks] could not stop task", error);
				Alert.alert(t({ message: "Couldn't stop the background task" }));
			});

	if (tasks.length > 0)
		return (
			<RunningTasks
				now={now}
				onStop={answered ? stop : undefined}
				tasks={tasks}
			/>
		);
	if (loaded) return null;
	return (
		<HostReadState
			message={t({ message: "Could not load the running tasks." })}
			onRetry={async () => chat.retryHistory()}
			status={failed ? "failed" : "pending"}
		/>
	);
}
