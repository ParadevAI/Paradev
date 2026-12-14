import type { Meta, StoryObj } from "@storybook/react-vite";
import { BrailleSpinner } from "./braille-spinner";

const meta = {
	title: "AI Elements/BrailleSpinner",
	component: BrailleSpinner,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof BrailleSpinner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Muted: Story = {
	args: { className: "text-muted-foreground" },
};

export const Large: Story = {
	args: { className: "text-3xl" },
};

export const InToolRow: Story = {
	render: (args) => (
		<div className="flex items-center gap-1.5 font-mono text-xs">
			<span className="flex h-3 w-3 shrink-0 items-center justify-center overflow-hidden">
				<BrailleSpinner {...args} />
			</span>
			<span>Bash</span>
			<span className="text-muted-foreground">bun, vitest</span>
		</div>
	),
};
