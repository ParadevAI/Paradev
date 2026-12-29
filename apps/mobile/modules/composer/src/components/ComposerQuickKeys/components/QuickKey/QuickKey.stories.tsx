import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { QuickKey } from "./QuickKey";

const meta = {
	title: "modules/QuickKey",
	component: QuickKey,
	decorators: [
		(Story) => (
			<View className="flex-row">
				<Story />
			</View>
		),
	],
	args: { quickKey: { id: "esc", label: "esc" }, onPress: action("key") },
} satisfies Meta<typeof QuickKey>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Label: Story = {};

export const Glyph: Story = {
	args: { quickKey: { id: "enter", symbol: "return", label: "Enter" } },
};
