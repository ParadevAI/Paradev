import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { ScrollToBottomButton } from "./ScrollToBottomButton";

const meta = {
	title: "workspace/ScrollToBottomButton",
	component: ScrollToBottomButton,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[200px] w-full">
				<Story />
			</View>
		),
	],
	args: { icon: "arrowDown", visible: true, onPress: action("scroll") },
} satisfies Meta<typeof ScrollToBottomButton>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Over a terminal, centered. */
export const Terminal: Story = {};

/** Over a chat, at the dock's right edge and the dock chip's size. */
export const Chat: Story = {
	args: {
		icon: "chevronDown",
		diameter: 44,
		className: "bottom-2 items-end px-3",
	},
};
