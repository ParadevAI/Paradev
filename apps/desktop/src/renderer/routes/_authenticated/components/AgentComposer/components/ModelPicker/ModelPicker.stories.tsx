import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ModelPicker } from "./ModelPicker";

const meta = {
	component: ModelPicker,
	args: {
		open: true,
		onOpenChange: fn(),
		onSelect: fn(),
		configOptions: [
			{
				id: "model",
				category: "model",
				label: "Model",
				currentValue: "gpt-6.2-astra",
				options: [
					{ id: "gpt-6.2-astra", label: "6.2 Astra" },
					{ id: "gpt-6.2-sol", label: "6.2 Sol" },
				],
			},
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
	decorators: [
		(Story) => (
			<div className="flex h-[440px] items-end justify-center">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ModelPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CodexSpeed: Story = {
	play: async ({ args }) => {
		const menu = within(await within(document.body).findByRole("menu"));
		const fast = menu.getByRole("button", { name: "Fast" });
		const ultrafast = menu.getByRole("button", { name: "Ultrafast" });
		await userEvent.click(fast);
		await expect(args.onSelect).toHaveBeenCalledWith("fast-mode", "on");
		await expect(fast).toHaveAttribute("aria-pressed", "true");
		await userEvent.click(ultrafast);
		await expect(args.onSelect).toHaveBeenLastCalledWith(
			"ultrafast-mode",
			"on",
		);
		await expect(ultrafast).toHaveAttribute("aria-pressed", "true");
		await expect(fast).toHaveAttribute("aria-pressed", "false");
		await userEvent.click(ultrafast);
		await expect(args.onSelect).toHaveBeenLastCalledWith(
			"ultrafast-mode",
			"off",
		);
		await expect(args.onSelect).toHaveBeenCalledTimes(3);
	},
};
