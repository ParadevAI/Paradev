import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./button";
import { Spinner } from "./spinner";

const meta = {
	title: "UI/Spinner",
	component: Spinner,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Spinner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Large: Story = { args: { className: "size-8" } };

export const Muted: Story = {
	args: { className: "size-5 text-muted-foreground" },
};

export const CustomLabel: Story = {
	args: { "aria-label": "Starting the cloud workspace" },
};

export const InButton: Story = {
	render: (args) => (
		<Button disabled>
			<Spinner {...args} />
			Creating workspace
		</Button>
	),
};

export const WithStatusText: Story = {
	render: (args) => (
		<div className="flex items-center gap-2 text-sm text-muted-foreground">
			<Spinner {...args} />
			Cloning the repository
		</div>
	),
};
