import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ModePicker } from "./ModePicker";

const meta = {
	component: ModePicker,
	decorators: [
		(Story) => (
			<div className="flex h-72 w-96 items-end bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		modes: [
			{ id: "default", label: "Default" },
			{ id: "accept-edits", label: "Accept edits" },
			{ id: "auto", label: "Auto" },
			{ id: "plan", label: "Plan" },
		],
		currentModeId: "auto",
		onSelect: fn(),
	},
} satisfies Meta<typeof ModePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AntigravityAuto: Story = {};

export const AntigravityMenu: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Approve for me" }),
		);
		const body = within(document.body);
		await waitFor(() =>
			expect(
				body.getByRole("menuitem", { name: /^Approve for me/, current: true }),
			).toBeVisible(),
		);
	},
};

export const SelectAutoFromCompactPicker: Story = {
	args: { currentModeId: "default", iconOnly: true },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Ask for approval" }),
		);
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("menu")).toBeVisible());
		await userEvent.click(
			body.getByRole("menuitem", { name: /^Approve for me/ }),
		);
		await expect(args.onSelect).toHaveBeenCalledWith("auto");
	},
};
