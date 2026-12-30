import { useLingui } from "@lingui/react/macro";
import * as Haptics from "expo-haptics";
import { Stack } from "expo-router";
import { HeaderToolbar } from "@/lib/navigation";
import { useWorkspaceDrawerStore } from "@/screens/(authenticated)/stores/workspaceDrawerStore";

/** Puts the drawer's menu button where Back is, and gives the back swipe to the drawer. */
export function WorkspaceDrawerButton() {
	const { t } = useLingui();
	const setOpen = useWorkspaceDrawerStore((state) => state.setOpen);
	return (
		<>
			<Stack.Screen
				options={{ headerBackVisible: false, gestureEnabled: false }}
			/>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					icon="menu"
					accessibilityLabel={t({ message: "Open menu" })}
					onPress={() => {
						void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
						setOpen(true);
					}}
				/>
			</HeaderToolbar>
		</>
	);
}
