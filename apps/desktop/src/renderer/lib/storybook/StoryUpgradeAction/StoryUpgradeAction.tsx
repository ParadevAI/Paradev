import type { Decorator } from "@storybook/react-vite";
import { createContext, useContext } from "react";
import type { UpgradeAction } from "renderer/hooks/useUpgradeAction/utils/upgradeActionFor";

const StoryUpgradeActionContext = createContext<UpgradeAction | null>({
	kind: "upgrade",
	planName: "Team",
	inApp: true,
});

/** Storybook loads this in place of the hook, which reads the session. */
export function useUpgradeAction(): UpgradeAction | null {
	return useContext(StoryUpgradeActionContext);
}

export function withUpgradeAction(action: UpgradeAction | null): Decorator {
	return (Story) => (
		<StoryUpgradeActionContext.Provider value={action}>
			<Story />
		</StoryUpgradeActionContext.Provider>
	);
}
