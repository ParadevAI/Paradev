import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { ValueMenuTrigger } from "./ValueMenuTrigger";

const meta = {
	title: "shared/ValueMenuTrigger",
	component: ValueMenuTrigger,
	decorators: [
		(Story) => (
			<View className="max-w-[240px] flex-row items-center gap-1">
				<Story />
			</View>
		),
	],
	args: { label: "Can view" },
} satisfies Meta<typeof ValueMenuTrigger>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** No label: the trigger is an ellipsis. */
export const Ellipsis: Story = { args: { label: undefined } };

export const Emphasized: Story = {
	args: { tone: "foreground", weight: "semibold", size: 16, chevron: "right" },
};

export const UpDownChevron: Story = { args: { chevron: "upDown", size: 14 } };

export const LongLabel: Story = {
	args: { label: "Anyone at Northwind Aerospace and Logistics Holding" },
};
