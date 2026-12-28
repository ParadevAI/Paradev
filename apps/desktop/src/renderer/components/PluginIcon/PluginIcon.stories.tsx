import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { PluginIcon } from "./PluginIcon";

const meta = {
	component: PluginIcon,
	parameters: { layout: "centered" },
	args: { pluginName: "beeper" },
} satisfies Meta<typeof PluginIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Image: Story = {
	play: async ({ canvasElement }) => {
		const image = within(canvasElement).getByAltText<HTMLImageElement>("");
		await image.decode();
		expect(image.naturalWidth).toBeGreaterThan(0);
	},
};

export const Glyph: Story = { args: { pluginName: "github" } };

export const Fallback: Story = { args: { pluginName: "team-tools" } };
