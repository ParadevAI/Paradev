import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { QuickKeysActionChip } from "./QuickKeysActionChip";

const meta = {
	title: "modules/QuickKeysActionChip",
	component: QuickKeysActionChip,
	args: {
		action: {
			symbol: "arrow.triangle.pull",
			tint: "open",
			label: "Pull request",
		},
		onPress: action("press"),
	},
} satisfies Meta<typeof QuickKeysActionChip>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = {};

export const Draft: Story = {
	args: {
		action: {
			symbol: "arrow.triangle.pull",
			tint: "draft",
			label: "Pull request",
		},
	},
};

export const Queued: Story = {
	args: {
		action: {
			symbol: "arrow.triangle.pull",
			tint: "queued",
			label: "Pull request",
		},
	},
};

export const Merged: Story = {
	args: {
		action: {
			symbol: "arrow.triangle.merge",
			tint: "merged",
			label: "Pull request",
		},
	},
};

export const Closed: Story = {
	args: {
		action: {
			symbol: "arrow.triangle.pull",
			tint: "closed",
			label: "Pull request",
		},
	},
};
