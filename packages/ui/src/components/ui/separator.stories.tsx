import type { Meta, StoryObj } from "@storybook/react-vite";
import { Separator } from "./separator";

const meta = {
	title: "UI/Separator",
	component: Separator,
	decorators: [
		(Story) => (
			<div className="w-96 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Horizontal: Story = {
	render: (args) => (
		<div className="text-sm">
			<p className="font-medium">fix/terminal-resize</p>
			<p className="text-muted-foreground">Opened from task PARA-3508</p>
			<Separator {...args} className="my-4" />
			<p>3 files changed, 42 additions and 7 deletions.</p>
		</div>
	),
};

export const Vertical: Story = {
	args: { orientation: "vertical" },
	render: (args) => (
		<div className="flex h-5 items-center gap-3 text-sm">
			<span>Changes</span>
			<Separator {...args} />
			<span>Checks</span>
			<Separator {...args} />
			<span>Review</span>
		</div>
	),
};

export const Semantic: Story = {
	args: { decorative: false },
	render: (args) => (
		<div className="grid gap-3 text-sm">
			<p>Local workspaces</p>
			<Separator {...args} />
			<p>Cloud workspaces</p>
		</div>
	),
};
