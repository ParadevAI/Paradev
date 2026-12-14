import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { QuickReplies } from "./QuickReplies";

const meta = {
	title: "pages/QuickReplies",
	component: QuickReplies,
	args: {
		disabled: false,
		onQuick: action("quick reply"),
		onPreset: action("preset"),
	},
} satisfies Meta<typeof QuickReplies>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Off while a draft is typed or a comment is posting. */
export const Disabled: Story = { args: { disabled: true } };
