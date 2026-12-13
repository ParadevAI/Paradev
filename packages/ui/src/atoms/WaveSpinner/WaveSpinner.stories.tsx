import type { Meta, StoryObj } from "@storybook/react-vite";
import { WaveSpinner } from "./WaveSpinner";

const meta = {
	title: "Atoms/WaveSpinner",
	component: WaveSpinner,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof WaveSpinner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {
	args: { className: "text-amber-500" },
};

export const Creating: Story = {
	args: { className: "text-muted-foreground" },
};

export const Compact: Story = {
	args: { className: "text-foreground/80", size: "compact" },
};

export const Enlarged: Story = {
	args: { className: "text-amber-500" },
	render: (args) => (
		<div className="origin-top-left scale-[6]">
			<WaveSpinner {...args} />
		</div>
	),
};
