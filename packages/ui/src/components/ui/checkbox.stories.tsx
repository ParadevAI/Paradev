import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Checkbox } from "./checkbox";
import { Label } from "./label";

const meta = {
	title: "UI/Checkbox",
	component: Checkbox,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		"aria-label": "Open a draft pull request when checks pass",
		onCheckedChange: fn(),
	},
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unchecked: Story = {};

export const Checked: Story = { args: { defaultChecked: true } };

export const Indeterminate: Story = {
	args: { checked: "indeterminate" },
	play: async ({ canvasElement }) => {
		const checkbox = within(canvasElement).getByRole("checkbox");
		await expect(checkbox).toHaveAttribute("aria-checked", "mixed");
		await expect(checkbox.querySelector(".lucide-minus")).toBeVisible();
		await expect(checkbox.querySelector(".lucide-check")).not.toBeVisible();
	},
};

export const Disabled: Story = { args: { disabled: true } };

export const DisabledChecked: Story = {
	args: { disabled: true, defaultChecked: true },
};

export const Invalid: Story = { args: { "aria-invalid": true } };

export const WithLabel: Story = {
	args: { id: "draft-pr", "aria-label": undefined },
	render: (args) => (
		<div className="flex items-start gap-3">
			<Checkbox {...args} />
			<div className="grid gap-1.5">
				<Label htmlFor="draft-pr">Open a draft pull request</Label>
				<p className="text-muted-foreground text-sm">
					The agent opens it when its checks pass.
				</p>
			</div>
		</div>
	),
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByText("Open a draft pull request"));
		await expect(canvas.getByRole("checkbox")).toBeChecked();
		await expect(args.onCheckedChange).toHaveBeenCalledWith(true);
	},
};
