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
		label: "Waking up workspace",
		detail:
			"This cloud workspace is waking up, which can take up to 30 seconds after it has been idle.",
		trailing: "~24s",
		top: 16,
		onRetry: action("retry"),
	},
} satisfies Meta<typeof ConnectionPill>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A cloud workspace waking, with the countdown. */
export const Waking: Story = {};

/** The countdown ran out. */
export const StillWaking: Story = {
	args: { label: "Still waking up…", trailing: null },
};

export const Connecting: Story = {
	args: { label: "Connecting…", detail: undefined, trailing: null },
};

export const Reconnecting: Story = {
	args: { label: "Reconnecting…", detail: undefined, trailing: null },
};

/** A new cloud workspace's box is starting; there is nothing to retry yet. */
export const Starting: Story = {
	args: {
		label: "Starting cloud workspace",
		detail: undefined,
		trailing: null,
		onRetry: undefined,
	},
};
