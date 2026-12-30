import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { HomeEmptyState } from "./HomeEmptyState";

const meta = {
	title: "home/HomeEmptyState",
	component: HomeEmptyState,
	parameters: { fullBleed: true },
	args: { onNewWorkspace: action("new workspace") },
	decorators: [
		(Story) => (
			<View className="h-96">
				<Story />
			</View>
		),
	],
} satisfies Meta<typeof HomeEmptyState>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const VoiceModeActive: Story = { args: { onNewWorkspace: undefined } };
