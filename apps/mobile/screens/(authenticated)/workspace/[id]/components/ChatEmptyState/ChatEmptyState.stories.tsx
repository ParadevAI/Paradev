import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { ChatEmptyState } from "./ChatEmptyState";

const meta = {
	title: "workspace/ChatEmptyState",
	component: ChatEmptyState,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[320px] w-full">
				<Story />
			</View>
		),
	],
} satisfies Meta<typeof ChatEmptyState>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
