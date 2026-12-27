import type { Meta, StoryObj } from "@storybook/react-vite";
import { Loader } from "./loader";

const meta = {
	title: "AI Elements/Loader",
	component: Loader,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Loader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Small: Story = {
	args: { size: 12 },
};

export const Large: Story = {
	args: { size: 32 },
};

export const Muted: Story = {
	args: { className: "text-muted-foreground" },
};

export const WithLabel: Story = {
	args: { size: 14, className: "text-muted-foreground" },
	render: (args) => (
		<div className="flex items-center gap-2 text-muted-foreground">
			<Loader {...args} />
			<span>Connecting to the workspace…</span>
		</div>
	),
};
