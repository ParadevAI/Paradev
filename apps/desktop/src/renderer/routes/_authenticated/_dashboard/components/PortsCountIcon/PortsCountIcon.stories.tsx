import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { PortsCountIcon } from "./PortsCountIcon";

const meta = {
	component: PortsCountIcon,
	decorators: [
		(Story) => (
			<div className="flex gap-4 bg-sidebar p-6 text-muted-foreground">
				<Story />
			</div>
		),
	],
	args: { count: 3 },
} satisfies Meta<typeof PortsCountIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnePort: Story = {};

export const ManyPorts: Story = { args: { count: 12 } };

export const Small: Story = { args: { size: "sm" } };

/** "9+" keeps the corner of a one-digit badge and grows left, over the icon. */
export const BadgeGrowsLeft: Story = {
	render: (args) => (
		<>
			<span data-ports="one">
				<PortsCountIcon {...args} count={3} />
			</span>
			<span data-ports="many">
				<PortsCountIcon {...args} count={12} />
			</span>
		</>
	),
	args: { size: "sm" },
	play: async ({ canvasElement }) => {
		const corner = (key: string) => {
			const host = canvasElement.querySelector(`[data-ports=${key}] > span`);
			const badge = host?.querySelector("[data-slot=count-badge]");
			const box = host?.getBoundingClientRect();
			const pill = badge?.getBoundingClientRect();
			return {
				right: (pill?.right ?? 0) - (box?.right ?? 0),
				width: pill?.width ?? 0,
			};
		};
		const one = corner("one");
		const many = corner("many");
		await expect(many.width).toBeGreaterThan(one.width);
		await expect(many.right).toBeLessThanOrEqual(one.right + 0.5);
	},
};
