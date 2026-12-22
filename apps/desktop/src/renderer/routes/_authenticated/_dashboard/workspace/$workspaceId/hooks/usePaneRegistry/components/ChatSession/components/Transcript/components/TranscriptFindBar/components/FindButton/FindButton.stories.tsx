import type { Meta, StoryObj } from "@storybook/react-vite";
import { HiChevronDown, HiMiniXMark } from "react-icons/hi2";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { FindButton } from "./FindButton";

const meta = {
	component: FindButton,
	args: {
		label: "Next (Enter)",
		onClick: fn(),
		children: <HiChevronDown className="size-3.5" />,
	},
} satisfies Meta<typeof FindButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Enabled: Story = {
	play: async ({ args, canvasElement }) => {
		const button = within(canvasElement).getByRole("button", {
			name: "Next (Enter)",
		});
		button.focus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onClick).toHaveBeenCalledTimes(1);
		await waitFor(() =>
			expect(within(document.body).getByRole("tooltip")).toBeVisible(),
		);
	},
};

export const Disabled: Story = { args: { disabled: true } };

export const Close: Story = {
	args: {
		label: "Close (Esc)",
		children: <HiMiniXMark className="size-3.5" />,
	},
};
