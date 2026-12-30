import { useLingui } from "@lingui/react/macro";
import { formatCompactRelativeTime } from "@superset/i18n/format";
import { useRouter } from "expo-router";
import { Activity } from "lucide-react-native";
import { useCallback, useEffect } from "react";
import { Alert } from "react-native";
import { Text } from "@/components/ui/text";
import { useMinuteClock } from "@/screens/(authenticated)/(home)/hooks/useMinuteClock";
import { useRunningTasksStore } from "../../../../stores/runningTasksStore";
import type { RunningTask } from "../../../../utils/runningTasks";
import { DockChip } from "../DockChip";

export function RunningTasksChip({
	workspaceId,
	sessionId,
	tasks,
	stopBackgroundTask,
}: {
	workspaceId: string;
	sessionId: string;
	tasks: RunningTask[];
	stopBackgroundTask: (taskId: string) => Promise<boolean>;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const now = useMinuteClock(true);

	const stop = useCallback(
		(taskId: string) =>
			stopBackgroundTask(taskId)
				.catch((error: unknown) => {
					console.warn("[RunningTasksChip] could not stop the task", error);
					return false;
				})
				.then((stopped) => {
					if (!stopped)
						Alert.alert(t({ message: "Couldn't stop the background task" }));
				}),
		[stopBackgroundTask, t],
	);
	useEffect(() => {
		useRunningTasksStore.getState().publish(sessionId, { tasks, stop });
	}, [sessionId, tasks, stop]);
	useEffect(
		() => () => useRunningTasksStore.getState().clear(sessionId),
		[sessionId],
	);

	const [oldest] = tasks;
	return (
		<DockChip
			count={tasks.length}
			icon={Activity}
			iconClassName="text-amber-500"
			label={t({ message: "Running" })}
			onPress={() =>
				router.push({
					pathname: "/(authenticated)/workspace/[id]/running-tasks",
					params: { id: workspaceId, session: sessionId },
				})
			}
		>
			{oldest ? (
				<Text className="text-muted-foreground/60 text-[15px]">
					{formatCompactRelativeTime(oldest.startedAtMs, now)}
				</Text>
			) : null}
		</DockChip>
	);
}
