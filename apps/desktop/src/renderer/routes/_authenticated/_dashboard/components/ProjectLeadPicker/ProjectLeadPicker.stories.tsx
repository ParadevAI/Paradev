import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ProjectLeadPicker } from "./ProjectLeadPicker";

const meta = {
	component: ProjectLeadPicker,
	decorators: [
		(Story) => (
			<div className="bg-background p-6">
				<Story />
			</div>
		),
	],
	args: {
		people: [
			{ id: "satya", name: "Satya Patel", image: null },
			{ id: "kiet", name: "Kiet Ho", image: null },
		],
		value: "satya",
		onChange: fn(),
		children: (
			<button
				type="button"
				className="rounded-md border border-border/60 px-2 py-1 text-xs"
			>
				Pick a lead
			</button>
		),
	},
} satisfies Meta<typeof ProjectLeadPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

const openMenu: Story["play"] = async ({ canvasElement }) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "Pick a lead" }),
	);
	await waitFor(() =>
		expect(within(document.body).getByRole("menu")).toBeVisible(),
	);
};

const expectChecked = async (name: RegExp, iconCount: number) => {
	const item = within(document.body).getByRole("menuitem", { name });
	await expect(item.querySelectorAll("svg")).toHaveLength(iconCount);
};

export const WithLead: Story = {
	play: async (context) => {
		await openMenu(context);
		await expectChecked(/Satya Patel/, 1);
	},
};

export const NoLead: Story = {
	args: { value: null },
	play: async (context) => {
		await openMenu(context);
		await expectChecked(/No lead/, 2);
	},
};

export const WithInvite: Story = {
	args: { onInvite: fn() },
	play: async (context) => {
		await openMenu(context);
		await expect(
			within(document.body).getByRole("menuitem", { name: "Invite member" }),
		).toBeVisible();
	},
};
