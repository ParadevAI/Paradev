import type { Meta, StoryObj } from "@storybook/react-native";
import { SessionAttentionDot } from "./SessionAttentionDot";

const meta = {
	title: "modules/SessionAttentionDot",
	component: SessionAttentionDot,
	args: { attention: "working" },
} satisfies Meta<typeof SessionAttentionDot>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Pings. */
export const Working: Story = {};

/** Pings. */
export const Permission: Story = { args: { attention: "permission" } };

/** Pings. */
export const Failed: Story = { args: { attention: "failed" } };

/** Finished work holds still. */
export const Review: Story = { args: { attention: "review" } };
