import { useLingui } from "@lingui/react/macro";
import { formatAge } from "@superset/i18n/format";
import { useRouter } from "expo-router";
import { Activity } from "lucide-react-native";
import { Text } from "@/components/ui/text";
import { useMinuteClock } from "@/screens/(authenticated)/hooks/useMinuteClock";
import type { RunningTask } from "../../../../utils/runningTasks";
import { DockChip } from "../DockChip";

export function RunningTasksChip({
	workspaceId,
	sessionId,
	tasks,
}: {
	workspaceId: string;
	sessionId: string;
	tasks: RunningTask[];
}) {
	const { t } = useLingui();
	const router = useRouter();
	const now = useMinuteClock(true);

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
					{formatAge(oldest.startedAtMs, now)}
				</Text>
			) : null}
		</DockChip>
	);
}
