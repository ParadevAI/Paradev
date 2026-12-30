import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { RowHairline } from "./RowHairline";

const meta = {
	title: "home/RowHairline",
	component: RowHairline,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-12 w-full justify-center px-4">
				<Text>All hosts</Text>
				<Story />
			</View>
		),
	],
	args: {},
} satisfies Meta<typeof RowHairline>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
