import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { OutgoingBubble } from "./OutgoingBubble";

const meta = {
	title: "workspace/OutgoingBubble",
	component: OutgoingBubble,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: { children: <Text>Run the mobile tests again.</Text> },
} satisfies Meta<typeof OutgoingBubble>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** In the outbox until the host has it. */
export const Dimmed: Story = { args: { dimmed: true } };

/** Open in the composer. */
export const Highlighted: Story = { args: { highlighted: true } };

export const LongText: Story = {
	args: {
		children: (
			<Text>
				The home list still shows archived cloud workspaces for a second after
				you archive one. Find where the list query and the realtime patch
				disagree, and fix it at the source.
			</Text>
		),
	},
};
