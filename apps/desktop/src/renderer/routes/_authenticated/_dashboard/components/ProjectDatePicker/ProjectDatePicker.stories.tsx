import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ProjectDatePicker } from "./ProjectDatePicker";

const meta = {
	component: ProjectDatePicker,
	decorators: [
		(Story) => (
			<div className="bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		value: null,
		onChange: fn(),
		children: (
			<button
				type="button"
				className="rounded-md border border-border/60 px-2 py-1 text-xs"
			>
				Pick a date
			</button>
		),
	},
} satisfies Meta<typeof ProjectDatePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

const openCalendar: Story["play"] = async ({ canvasElement }) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "Pick a date" }),
	);
	await waitFor(() =>
		expect(within(document.body).getByRole("dialog")).toBeVisible(),
	);
};

export const Empty: Story = {
	play: async (context) => {
		await openCalendar(context);
		await expect(
			within(document.body).queryByRole("button", { name: "Clear date" }),
		).toBeNull();
	},
};

export const Chosen: Story = {
	args: { value: "2026-10-18" },
	play: async (context) => {
		await openCalendar(context);
		const body = within(document.body);
		await expect(body.getByText("October 2026")).toBeVisible();
		await expect(
			body.getByRole("button", { name: "Clear date" }),
		).toBeVisible();
	},
};
