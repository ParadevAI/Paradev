import type { Meta, StoryObj } from "@storybook/react-vite";
import { StatusWord } from "./StatusWord";

const meta = {
	component: StatusWord,
	args: { status: "failed" },
} satisfies Meta<typeof StatusWord>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Failed: Story = {};

export const Denied: Story = { args: { status: "declined" } };

export const Stopped: Story = { args: { status: "canceled" } };

/** Running and completed calls show no word. */
export const Completed: Story = { args: { status: "completed" } };
