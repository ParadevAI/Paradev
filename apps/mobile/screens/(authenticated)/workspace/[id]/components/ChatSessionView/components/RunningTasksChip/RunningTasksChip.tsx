import { useLingui } from "@lingui/react/macro";
import { formatCompactRelativeTime } from "@superset/i18n/format";
import { useRouter } from "expo-router";
import { Activity } from "lucide-react-native";
import { useEffect } from "react";
import { Text } from "@/components/ui/text";
import { useMinuteClock } from "@/screens/(authenticated)/hooks/useMinuteClock";
import { useRunningTasksStore } from "../../../../stores/runningTasksStore";
import type { RunningTask } from "../../../../utils/runningTasks";
import { DockChip } from "../DockChip";

export function RunningTasksChip({
	workspaceId,
	sessionId,
	tasks,
	onStop,
}: {
	workspaceId: string;
	sessionId: string;
	tasks: RunningTask[];
	onStop: (taskId: string) => Promise<void>;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const now = useMinuteClock(true);

	useEffect(() => {
		useRunningTasksStore.getState().publish(sessionId, { tasks, stop: onStop });
	}, [sessionId, tasks, onStop]);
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
				router.navigate({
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
