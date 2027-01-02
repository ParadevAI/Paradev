import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { OutOfMemoryView } from "./OutOfMemoryView";

const meta = {
	title: "workspace/OutOfMemoryView",
	component: OutOfMemoryView,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[520px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		cloud: { name: "Fix relay reconnect", branch: "kiet/relay-reconnect" },
		largestSize: false,
		restarting: false,
		retrying: false,
		onResize: action("resize"),
		onRestart: action("restart"),
		onRetry: action("retry"),
	},
} satisfies Meta<typeof OutOfMemoryView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Retrying: Story = { args: { retrying: true } };

/** The plan offers nothing larger. */
export const LargestSize: Story = { args: { largestSize: true } };

export const Restarting: Story = {
	args: { largestSize: true, restarting: true },
};
