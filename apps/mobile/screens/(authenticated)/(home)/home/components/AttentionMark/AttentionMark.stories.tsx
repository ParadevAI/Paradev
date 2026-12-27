import type { Meta, StoryObj } from "@storybook/react-native";
import { AttentionMark } from "./AttentionMark";

const meta = {
	title: "home/AttentionMark",
	component: AttentionMark,
	args: { attention: "working" },
	argTypes: {
		attention: {
			control: "select",
			options: ["working", "permission", "failed", "review"],
		},
	},
} satisfies Meta<typeof AttentionMark>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Working: Story = {};

export const NeedsInput: Story = { args: { attention: "permission" } };

export const Failed: Story = { args: { attention: "failed" } };

export const ReadyForReview: Story = { args: { attention: "review" } };
