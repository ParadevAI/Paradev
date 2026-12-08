import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ZoomMenu } from "./ZoomMenu";

const meta = {
	title: "Chat/ZoomMenu",
	component: ZoomMenu,
	decorators: [
		(Story) => (
			<div className="flex justify-end bg-background p-4 text-foreground">
				<Story />
			</div>
		),
	],
	args: { zoom: "fit", onChange: fn(), className: "hover:bg-foreground/10" },
} satisfies Meta<typeof ZoomMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fit: Story = {};

export const HalfSize: Story = { args: { zoom: 0.5 } };

export const Enlarged: Story = { args: { zoom: 1.5 } };

export const PickByKeyboard: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.tab();
		const trigger = within(canvasElement).getByRole("button", {
			name: /^Zoom/,
		});
		await expect(trigger).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		const menu = await within(document.body).findByRole("menu");
		await waitFor(() => expect(menu).toBeVisible());
		await userEvent.click(
			within(menu).getByRole("menuitemradio", { name: "150%" }),
		);
		await expect(args.onChange).toHaveBeenCalledWith(1.5);
	},
};

export const BackToFit: Story = {
	args: { zoom: 0.75 },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: /^Zoom/ }),
		);
		await userEvent.click(
			await within(document.body).findByRole("menuitemradio", { name: "Fit" }),
		);
		await expect(args.onChange).toHaveBeenCalledWith("fit");
	},
};
