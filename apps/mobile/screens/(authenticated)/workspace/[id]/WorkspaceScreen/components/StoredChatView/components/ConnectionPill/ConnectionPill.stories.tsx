import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { ConnectionPill } from "./ConnectionPill";

const meta = {
	title: "workspace/ConnectionPill",
	component: ConnectionPill,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[80px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		label: "Reconnecting…",
		top: 16,
		onRetry: action("retry"),
	},
} satisfies Meta<typeof ConnectionPill>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Reconnecting: Story = {};

export const Connecting: Story = {
	args: { label: "Connecting…" },
};
