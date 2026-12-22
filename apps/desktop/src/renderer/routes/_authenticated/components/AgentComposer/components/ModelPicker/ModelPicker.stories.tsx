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
			...["Fast", "Ultrafast"].map((name) => ({
				id: `${name.toLowerCase()}-mode`,
				category: "speed",
				label: `${name} mode`,
				currentValue: "off",
				options: [
					{ id: "on", label: "On" },
					{ id: "off", label: "Off" },
				],
			})),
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
			["fast-mode", "on"],
			["ultrafast-mode", "on"],
			["ultrafast-mode", "off"],
		]);
	},
};
