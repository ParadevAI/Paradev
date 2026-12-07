import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { MAX_ICONS } from "../../constants";
import { ToolIconStack } from "./ToolIconStack";

const meta = {
	component: ToolIconStack,
	decorators: [
		(Story) => (
			<div data-testid="frame">
				<Story />
			</div>
		),
	],
	args: { sources: ["conductor"] },
} satisfies Meta<typeof ToolIconStack>;

export default meta;
type Story = StoryObj<typeof meta>;

const iconsIn = (canvasElement: HTMLElement) =>
	Array.from(
		canvasElement.querySelector("[data-testid=frame] > span")?.children ?? [],
	);

export const OneTool: Story = {
	play: async ({ canvasElement }) => {
		await expect(iconsIn(canvasElement)).toHaveLength(1);
	},
};

export const ThreeTools: Story = {
	args: { sources: ["conductor", "t3code", "orca"] },
	play: async ({ canvasElement }) => {
		const icons = iconsIn(canvasElement);
		await expect(icons).toHaveLength(3);
		const [first, second] = icons.map((icon) => icon.getBoundingClientRect());
		await expect(second?.left).toBeLessThan(first?.right ?? 0);
	},
};

export const MoreThanThreeTools: Story = {
	args: { sources: ["emdash", "cursor", "herdr", "paseo", "orca"] },
	play: async ({ canvasElement }) => {
		await expect(iconsIn(canvasElement)).toHaveLength(MAX_ICONS);
	},
};

export const Small: Story = {
	args: { sources: ["conductor", "claude-squad", "cursor"], size: "sm" },
	play: async ({ canvasElement }) => {
		const icons = iconsIn(canvasElement);
		await expect(icons).toHaveLength(3);
		for (const icon of icons) {
			await expect(icon.getBoundingClientRect().height).toBe(16);
		}
	},
};
