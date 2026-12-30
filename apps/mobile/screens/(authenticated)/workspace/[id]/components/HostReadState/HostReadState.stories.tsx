import type { Meta, StoryObj } from "@storybook/react-native";
import { HostReadState } from "./HostReadState";

const meta = {
	title: "workspace/HostReadState",
	component: HostReadState,
	parameters: { fullBleed: true },
	args: {
		status: "failed",
		message: "Could not load the changes.",
		onRetry: (): Promise<unknown> => Promise.resolve(),
	},
} satisfies Meta<typeof HostReadState>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Failed: Story = {};

export const Pending: Story = { args: { status: "pending" } };

/** Press "Try again": the button stays busy because the retry never answers. */
export const Retrying: Story = {
	args: { onRetry: () => new Promise(() => {}) },
};
