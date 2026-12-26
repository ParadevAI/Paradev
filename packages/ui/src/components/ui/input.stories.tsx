import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Input } from "./input";

const meta = {
	title: "UI/Input",
	component: Input,
	args: {
		"aria-label": "Workspace name",
		placeholder: "Workspace name",
		onChange: fn(),
	},
	decorators: [
		(Story) => (
			<div className="w-96 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Filled: Story = {
	args: { defaultValue: "Fix terminal resize" },
};

export const Disabled: Story = {
	args: { defaultValue: "fix/terminal-resize", disabled: true },
};

export const ReadOnly: Story = {
	args: {
		"aria-label": "Repository path",
		defaultValue: "~/code/paradev",
		readOnly: true,
	},
};

export const Invalid: Story = {
	args: {
		"aria-label": "Branch name",
		defaultValue: "fix terminal resize",
		"aria-invalid": true,
	},
};

export const Ghost: Story = {
	args: {
		variant: "ghost",
		"aria-label": "Task title",
		placeholder: "Task title",
		defaultValue: "Terminal does not resize after the sidebar closes",
		className: "w-full",
	},
};

export const Password: Story = {
	args: {
		type: "password",
		"aria-label": "API key",
		placeholder: "API key",
		defaultValue: "sk_live_4f9a1c27d8",
	},
};

export const File: Story = {
	args: { type: "file", "aria-label": "Environment file", placeholder: "" },
};

export const Typing: Story = {
	play: async ({ canvasElement, args }) => {
		const input = within(canvasElement).getByRole("textbox");
		await userEvent.type(input, "Add dark mode");
		await expect(input).toHaveValue("Add dark mode");
		await expect(args.onChange).toHaveBeenCalled();
	},
};
