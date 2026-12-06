import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChatSketch } from "./ChatSketch";

const meta = {
	component: ChatSketch,
	decorators: [
		(Story) => (
			<div className="flex h-44 w-80 flex-col overflow-hidden rounded-t-lg border border-border border-b-0 bg-background">
				<Story />
			</div>
		),
	],
	args: { active: true },
} satisfies Meta<typeof ChatSketch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {};

export const Inactive: Story = {
	args: { active: false },
};
