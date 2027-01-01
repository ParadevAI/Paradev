import { useLingui } from "@lingui/react/macro";
import {
	nextMachineSize,
	workspaceMachineSize,
} from "@superset/shared/billing";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useBoxOutOfMemory } from "@/hooks/useBoxPressure";
import { useCloudWorkspaces } from "@/hooks/useCloudWorkspaces";
import { useIsSandboxWaking } from "@/hooks/useIsSandboxWaking";
import { useMachineSizeOptions } from "@/hooks/useMachineSizeOptions";
import { HeaderToolbar } from "@/lib/navigation";
import { MachineSizeList } from "@/screens/(authenticated)/components/MachineSizeList";
import { useMachineControls } from "@/screens/(authenticated)/hooks/useMachineControls";

export function MachineSizeSheet() {
	const { t } = useLingui();
	const { id } = useLocalSearchParams<{ id: string }>();
	const router = useRouter();
	const navigation = useNavigation();
	const { workspaces } = useCloudWorkspaces();
	const { options, failed, refetch } = useMachineSizeOptions();
	const outOfMemory = useBoxOutOfMemory(id);
	const waking = useIsSandboxWaking(id);
	const { busy, pendingSize, failedSize, confirmResize } =
		useMachineControls(id);

	const cloud = workspaces.find((row) => row.id === id);
	const currentSize = cloud ? workspaceMachineSize(cloud.machineSize) : null;

	return (
		<>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					icon="close"
					accessibilityLabel={t({ message: "Close" })}
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="px-6 pb-10"
				contentInsetAdjustmentBehavior="automatic"
			>
				<MachineSizeList
					options={options}
					selectedSize={currentSize}
					suggestedSize={
						outOfMemory && currentSize
							? nextMachineSize(
									options.map((option) => option.size),
									currentSize,
								)
							: null
					}
					pendingSize={pendingSize}
					failed={failed}
					onRetry={refetch}
					onSelect={(option) => {
						if (busy) return;
						if (option.size === currentSize && option.size !== failedSize)
							return;
						confirmResize(option, {
							asleep: cloud?.status === "asleep" && !waking,
							onResized: () => {
								// Closed by hand while it ran: there is no sheet left to pop.
								if (navigation.isFocused()) router.back();
							},
						});
					}}
				/>
			</ScrollView>
		</>
	);
}
