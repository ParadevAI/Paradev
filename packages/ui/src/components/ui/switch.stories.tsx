import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Label } from "./label";
import { Switch } from "./switch";

const meta = {
	title: "UI/Switch",
	component: Switch,
	args: {
		"aria-label": "Notify me when an agent needs input",
		onCheckedChange: fn(),
	},
	decorators: [
		(Story) => (
			<div className="w-96 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};

export const On: Story = { args: { defaultChecked: true } };

export const DisabledOff: Story = { args: { disabled: true } };

export const DisabledOn: Story = {
	args: { disabled: true, defaultChecked: true },
};

export const SettingRow: Story = {
	args: { id: "auto-archive", "aria-label": undefined, defaultChecked: true },
	render: (args) => (
		<div className="flex items-center justify-between gap-6">
			<div className="space-y-1">
				<Label htmlFor="auto-archive">Archive merged workspaces</Label>
				<p className="text-sm text-muted-foreground">
					Archive a workspace when its pull request is merged.
				</p>
			</div>
			<Switch {...args} />
		</div>
	),
};

export const Toggled: Story = {
	play: async ({ canvasElement, args }) => {
		const control = within(canvasElement).getByRole("switch");
		await userEvent.click(control);
		await expect(control).toBeChecked();
		await expect(args.onCheckedChange).toHaveBeenCalledWith(true);
	},
};
