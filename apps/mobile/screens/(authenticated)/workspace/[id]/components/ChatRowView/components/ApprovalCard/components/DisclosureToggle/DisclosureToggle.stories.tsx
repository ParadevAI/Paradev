import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { DisclosureToggle } from "./DisclosureToggle";

const meta = {
	title: "workspace/DisclosureToggle",
	component: DisclosureToggle,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		children: "Full command",
		expanded: false,
		onToggle: action("toggle"),
	},
} satisfies Meta<typeof DisclosureToggle>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Expanded: Story = { args: { expanded: true } };
