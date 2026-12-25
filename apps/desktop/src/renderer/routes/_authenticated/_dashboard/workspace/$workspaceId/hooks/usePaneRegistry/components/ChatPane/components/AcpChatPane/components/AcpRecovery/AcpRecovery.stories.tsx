import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { AcpRecovery } from "./AcpRecovery";

const meta = {
	component: AcpRecovery,
	args: { reason: "stopped", onStartNew: fn() },
} satisfies Meta<typeof AcpRecovery>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RetriesExhausted: Story = {
	args: {
		detail: "The agent stopped while resuming the conversation.",
		onResume: fn(),
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Start a new chat" }),
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: "Retry recovery" }),
		);
		await expect(args.onResume).toHaveBeenCalledTimes(1);
		await expect(args.onStartNew).not.toHaveBeenCalled();
	},
};

export const InTerminal: Story = { args: { reason: "in-terminal" } };
export const NoTranscript: Story = { args: { reason: "no-transcript" } };
