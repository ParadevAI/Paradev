import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, mocked, userEvent, within } from "storybook/test";
import { ModelPicker } from "./ModelPicker";

const meta = {
	component: ModelPicker,
	parameters: { layout: "centered" },
	args: {
		open: true,
		onOpenChange: fn(),
		onSelect: fn(),
		configOptions: [
			{
				id: "reasoning_effort",
				category: "thought_level",
				label: "Reasoning effort",
				currentValue: "medium",
				options: [
					{ id: "low", label: "Low" },
					{ id: "medium", label: "Medium" },
					{ id: "high", label: "High" },
				],
			},
			{
				id: "speed",
				category: "speed",
				label: "Speed",
				currentValue: "off",
				options: [
					{ id: "off", label: "Off" },
					{ id: "on", label: "Fast mode" },
					{ id: "ultrafast", label: "Ultrafast mode" },
				],
			},
		],
	},
} satisfies Meta<typeof ModelPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CodexSpeed: Story = {
	play: async ({ args }) => {
		const menu = within(await within(document.body).findByRole("menu"));
		const fast = menu.getByRole("button", { name: "Fast" });
		const ultrafast = menu.getByRole("button", { name: "Ultrafast" });
		await userEvent.click(fast);
		await expect(fast).toHaveAttribute("aria-pressed", "true");
		await userEvent.click(ultrafast);
		await expect(ultrafast).toHaveAttribute("aria-pressed", "true");
		await expect(fast).toHaveAttribute("aria-pressed", "false");
		await userEvent.click(ultrafast);
		await expect(ultrafast).toHaveAttribute("aria-pressed", "false");
		await expect(mocked(args.onSelect).mock.calls).toEqual([
			["speed", "on"],
			["speed", "ultrafast"],
			["speed", "off"],
		]);
	},
};
