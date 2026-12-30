import { useLingui } from "@lingui/react/macro";
import * as Haptics from "expo-haptics";
import { Stack } from "expo-router";
import { HeaderToolbar } from "@/lib/navigation";
import { useWorkspaceDrawerOffered } from "@/screens/(authenticated)/components/WorkspaceDrawer";
import { useWorkspaceDrawerStore } from "@/screens/(authenticated)/stores/workspaceDrawerStore";

/**
 * Where the drawer is offered, puts its menu button where Back is and gives
 * the back swipe to the drawer. Stays mounted when it is not offered: screen
 * options are not restored on unmount, so it has to set Back again itself.
 */
export function WorkspaceDrawerButton() {
	const { t } = useLingui();
	const offered = useWorkspaceDrawerOffered();
	const setOpen = useWorkspaceDrawerStore((state) => state.setOpen);
	return (
		<>
			<Stack.Screen
				options={{
					headerBackVisible: offered ? false : undefined,
					gestureEnabled: offered ? false : undefined,
				}}
			/>
			{offered ? (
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
			) : null}
		</>
	);
}
