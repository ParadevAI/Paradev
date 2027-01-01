import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { OutOfMemoryNotice } from "./OutOfMemoryNotice";

const meta = {
	title: "workspace/OutOfMemoryNotice",
	component: OutOfMemoryNotice,
	parameters: { fullBleed: true },
	args: {
		sizeName: "Medium",
		memoryGb: "8",
		suggestedName: "Large",
		onResize: action("resize"),
		onDismiss: action("dismiss"),
	},
} satisfies Meta<typeof OutOfMemoryNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The plan offers nothing larger. */
export const LargestSize: Story = {
	args: { sizeName: "Large", memoryGb: "16", suggestedName: null },
};
