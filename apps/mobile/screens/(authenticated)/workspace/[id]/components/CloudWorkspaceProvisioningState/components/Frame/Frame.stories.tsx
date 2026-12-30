import type { Meta, StoryObj } from "@storybook/react-native";
import { AlertCircle, Archive } from "lucide-react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { Frame } from "./Frame";

const meta = {
	title: "workspace/Frame",
	component: Frame,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="h-[360px] w-full">
				<Story />
			</View>
		),
	],
	args: {
		icon: AlertCircle,
		iconClassName: "text-destructive",
		children: (
			<Text className="text-lg font-semibold">Sandbox failed to start</Text>
		),
	},
} satisfies Meta<typeof Frame>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Failed: Story = {};

export const Archived: Story = {
	args: {
		icon: Archive,
		iconClassName: "text-muted-foreground",
		children: (
			<Text className="text-lg font-semibold">This workspace is archived</Text>
		),
	},
};
