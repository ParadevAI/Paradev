import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { GlassSurface } from "./index";

const meta = {
	title: "components/GlassSurface",
	component: GlassSurface,
	args: {
		radius: 999,
		fallbackClassName: "bg-secondary rounded-full",
		children: null,
	},
	render: (args) => (
		<GlassSurface {...args}>
			<View className="px-3 py-1.5">
				<Text className="font-medium text-[13px]">Link copied</Text>
			</View>
		</GlassSurface>
	),
} satisfies Meta<typeof GlassSurface>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Pill: Story = {};

export const Card: Story = {
	args: { radius: 20, fallbackClassName: "bg-secondary rounded-[20px]" },
	render: (args) => (
		<GlassSurface {...args}>
			<View className="w-64 gap-1 p-4">
				<Text className="font-semibold text-base">feat/mobile-share-sheet</Text>
				<Text className="text-muted-foreground text-sm">
					3 sessions · updated 4 min ago
				</Text>
			</View>
		</GlassSurface>
	),
};
