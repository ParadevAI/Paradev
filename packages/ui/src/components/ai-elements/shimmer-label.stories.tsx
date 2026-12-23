import type { Meta, StoryObj } from "@storybook/react-vite";
import { ShimmerLabel } from "./shimmer-label";

const meta = {
	title: "AI Elements/ShimmerLabel",
	component: ShimmerLabel,
	args: { children: "Running bun test" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ShimmerLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Shimmering: Story = {};

export const Settled: Story = {
	args: { isShimmering: false, children: "Ran bun test" },
};

export const MutedToolLabel: Story = {
	args: {
		className: "text-xs text-muted-foreground",
		children: "Thinking...",
		duration: 1.2,
	},
};

export const InTruncatingRow: Story = {
	args: { children: "Searching the codebase" },
	render: (args) => (
		<div className="flex w-64 items-center gap-1.5 text-xs text-muted-foreground">
			<ShimmerLabel {...args} />
			<span className="min-w-0 truncate">
				apps/desktop/src/renderer/routes/_authenticated/workspace
			</span>
		</div>
	),
};

/** A label that may shrink ends with "…" inside its row instead of running past it. */
export const CutInNarrowRow: Story = {
	args: {
		className: "min-w-0 shrink",
		children: "Searching the codebase for every caller of useWorkspaceSidebar",
	},
	render: (args) => (
		<div className="flex w-48 items-center text-xs">
			<ShimmerLabel {...args} />
		</div>
	),
};
