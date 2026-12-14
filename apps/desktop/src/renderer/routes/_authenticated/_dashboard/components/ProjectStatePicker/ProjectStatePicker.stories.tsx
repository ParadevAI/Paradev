import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ProjectStatePicker } from "./ProjectStatePicker";

const meta = {
	component: ProjectStatePicker,
	decorators: [
		(Story) => (
			<div className="w-[320px] bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		value: "planned",
		onChange: fn(),
		children: (
			<button
				type="button"
				className="rounded-md border border-border/60 px-2 py-1 text-xs"
			>
				Pick a status
			</button>
		),
	},
} satisfies Meta<typeof ProjectStatePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

const openMenuWithChecked =
	(label: string): Story["play"] =>
	async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Pick a status" }),
		);
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("menu")).toBeVisible());
		const checked = body.getByRole("menuitem", { name: label });
		await expect(checked.querySelectorAll("svg")).toHaveLength(2);
	};

export const Planned: Story = {
	play: openMenuWithChecked("Planned"),
};

export const Started: Story = {
	args: { value: "started" },
	play: openMenuWithChecked("In progress"),
};

export const Paused: Story = {
	args: { value: "paused" },
	play: openMenuWithChecked("Paused"),
};

export const Completed: Story = {
	args: { value: "completed" },
	play: openMenuWithChecked("Completed"),
};

export const Canceled: Story = {
	args: { value: "canceled" },
	play: openMenuWithChecked("Canceled"),
};
