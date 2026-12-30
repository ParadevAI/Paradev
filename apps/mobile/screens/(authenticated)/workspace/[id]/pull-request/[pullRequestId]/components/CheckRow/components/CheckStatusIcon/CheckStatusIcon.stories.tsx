import type { Meta, StoryObj } from "@storybook/react-native";
import { CheckStatusIcon } from "./CheckStatusIcon";

const meta = {
	title: "pull-request/CheckStatusIcon",
	component: CheckStatusIcon,
	args: { outcome: "passed" },
} satisfies Meta<typeof CheckStatusIcon>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Passed: Story = {};

export const Failed: Story = { args: { outcome: "failed" } };

/** Turns until the check settles. */
export const Running: Story = { args: { outcome: "running" } };

export const Skipped: Story = { args: { outcome: "skipped" } };
