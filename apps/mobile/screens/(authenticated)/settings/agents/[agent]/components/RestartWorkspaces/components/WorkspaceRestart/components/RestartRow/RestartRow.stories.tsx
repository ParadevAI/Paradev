import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { RestartRow } from "./RestartRow";

const meta = {
	title: "settings/RestartRow",
	component: RestartRow,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-5">
				<Story />
			</View>
		),
	],
	args: {
		name: "Rewrite the onboarding guide for cloud workspaces",
		state: "offered",
		onRestart: action("restart"),
		isLast: true,
	},
} satisfies Meta<typeof RestartRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Offered: Story = {};
export const Restarting: Story = { args: { state: "restarting" } };
export const Restarted: Story = { args: { state: "restarted" } };
