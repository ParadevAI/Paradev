import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { ScrollBox } from "./ScrollBox";

const meta = {
	title: "workspace/ScrollBox",
	component: ScrollBox,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: { children: <Text className="text-[13px]">Push the branch</Text> },
} satisfies Meta<typeof ScrollBox>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Scrolls: Story = {
	args: {
		children: (
			<Text className="text-[13px]">
				{Array.from(
					{ length: 16 },
					(_, index) => `Build packages/service-${index + 1}`,
				).join("\n")}
			</Text>
		),
	},
};
