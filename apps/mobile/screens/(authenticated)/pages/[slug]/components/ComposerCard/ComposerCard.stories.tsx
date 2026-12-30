import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { ComposerCard } from "./ComposerCard";

const meta = {
	title: "pages/ComposerCard",
	component: ComposerCard,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		children: (
			<Text className="text-muted-foreground text-base">Add a comment</Text>
		),
	},
} satisfies Meta<typeof ComposerCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LongContent: Story = {
	args: {
		children: (
			<Text className="text-base">
				The retention table on the second page says 14 days for Pro, but the
				pricing page says 30. Which one is correct? Please fix the wrong one and
				publish a new version.
			</Text>
		),
	},
};
