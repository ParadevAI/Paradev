import { useLingui } from "@lingui/react/macro";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { ScrollView } from "react-native";
import { HeaderToolbar } from "@/lib/navigation";
import { useMinuteClock } from "@/screens/(authenticated)/(home)/hooks/useMinuteClock";
import { useRunningTasksStore } from "../stores/runningTasksStore";
import { RunningTasks } from "./components/RunningTasks";

export function RunningTasksSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const { session } = useLocalSearchParams<{ session?: string }>();
	const running = useRunningTasksStore((state) =>
		session ? state.bySessionId[session] : undefined,
	);
	const now = useMinuteClock(true);
	const empty = !running;

	useEffect(() => {
		if (empty && router.canGoBack()) router.back();
	}, [empty, router]);

	return (
		<>
			<Stack.Screen options={{ title: t({ message: "Running tasks" }) }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="px-4 pb-10 pt-2"
				contentInsetAdjustmentBehavior="automatic"
			>
				{running ? (
					<RunningTasks now={now} onStop={running.stop} tasks={running.tasks} />
				) : null}
			</ScrollView>
		</>
	);
}
