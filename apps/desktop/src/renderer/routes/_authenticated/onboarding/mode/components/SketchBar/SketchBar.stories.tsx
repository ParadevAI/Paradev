import type { Meta, StoryObj } from "@storybook/react-vite";
import { SketchBar } from "./SketchBar";

const meta = {
	component: SketchBar,
	decorators: [
		(Story) => (
			<div className="w-60">
				<Story />
			</div>
		),
	],
	args: { width: "64%" },
} satisfies Meta<typeof SketchBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Highlighted: Story = {
	args: { width: "58%", className: "bg-foreground/50" },
};

export const ThinDiffLine: Story = {
	args: { width: "52%", className: "h-1 bg-destructive/60" },
};
