import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "../ui/button";
import { Pixel404 } from "./Pixel404";

const meta = {
	title: "Pixel 404",
	component: Pixel404,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Pixel404>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Small: Story = { args: { className: "max-w-40" } };

export const Colored: Story = { args: { className: "text-primary" } };

export const NotFoundPage: Story = {
	render: (args) => (
		<div className="flex min-h-[28rem] flex-col items-center justify-center gap-6 text-center">
			<Pixel404 {...args} />
			<div className="space-y-1">
				<h1 className="text-lg font-medium">Page not found</h1>
				<p className="text-sm text-muted-foreground">
					This page was moved, or its workspace was deleted.
				</p>
			</div>
			<Button variant="outline">Go to workspaces</Button>
		</div>
	),
};
