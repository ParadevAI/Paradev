import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { RestartWorkspaces } from "./RestartWorkspaces";

const meta = {
	title: "settings/RestartWorkspaces",
	component: RestartWorkspaces,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-5">
				<Story />
			</View>
		),
	],
	args: {
		workspaces: [
			{ id: "billing", name: "Fix the invoice rounding" },
			{ id: "docs", name: "Rewrite the onboarding guide for cloud workspaces" },
		],
		restartingId: null,
		restartedIds: new Set<string>(),
		onRestart: action("restart"),
	},
} satisfies Meta<typeof RestartWorkspaces>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Offered: Story = {};
export const Restarting: Story = { args: { restartingId: "billing" } };
export const OneRestarted: Story = {
	args: { restartedIds: new Set(["billing"]) },
};
