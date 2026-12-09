import type { Meta, StoryObj } from "@storybook/react-vite";
import { Label } from "./label";
import { Textarea } from "./textarea";

const meta = {
	title: "UI/Textarea",
	component: Textarea,
	args: {
		"aria-label": "Task description",
		placeholder: "Describe the task for the agent",
	},
	decorators: [
		(Story) => (
			<div className="w-[28rem] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const Filled: Story = {
	args: {
		defaultValue:
			"The terminal loses its scroll position when the pane is resized. Keep the same line at the top after a resize.",
	},
};

export const GrowsWithContent: Story = {
	args: {
		defaultValue: [
			"Steps to reproduce:",
			"1. Open a workspace with a long build log.",
			"2. Scroll up 200 lines.",
			"3. Drag the pane divider.",
			"",
			"Expected: the same line stays at the top.",
			"Actual: the terminal jumps to the bottom.",
			"",
			"Add a regression test for the resize handler.",
		].join("\n"),
	},
};

export const Invalid: Story = {
	args: { "aria-label": undefined, id: "setup-script", "aria-invalid": true },
	render: (args) => (
		<div className="space-y-2">
			<Label htmlFor="setup-script">Setup script</Label>
			<Textarea {...args} aria-describedby="setup-script-error" />
			<p id="setup-script-error" className="text-sm text-destructive">
				Enter a setup script, or turn off the setup step.
			</p>
		</div>
	),
};

export const Disabled: Story = {
	args: {
		disabled: true,
		defaultValue: "bun install && bun run db:migrate",
	},
};

export const ReadOnly: Story = {
	args: {
		readOnly: true,
		className: "font-mono",
		defaultValue: "git fetch origin main\ngit rebase origin/main",
	},
};
