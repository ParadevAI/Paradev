import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { RunErrorPopover } from "./RunErrorPopover";

const meta = {
	component: RunErrorPopover,
	args: {
		automationId: "digest",
		errorCode: null,
		error: [
			"The agent could not start.",
			...Array.from(
				{ length: 60 },
				(_, i) => `Attempt ${i + 1}: connection refused`,
			),
		].join("\n"),
	},
} satisfies Meta<typeof RunErrorPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LongError: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(dialog.clientHeight).toBeLessThan(window.innerHeight);
		await expect(dialog.scrollHeight).toBeGreaterThan(dialog.clientHeight);
		await expect(["auto", "scroll"]).toContain(
			getComputedStyle(dialog).overflowY,
		);
	},
};
