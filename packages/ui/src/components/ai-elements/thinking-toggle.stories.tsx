import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ThinkingToggle } from "./thinking-toggle";

const meta = {
	title: "AI Elements/ThinkingToggle",
	component: ThinkingToggle,
	args: { level: "off", onLevelChange: fn() },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ThinkingToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};

export const Medium: Story = { args: { level: "medium" } };

export const Max: Story = { args: { level: "xhigh" } };

export const Disabled: Story = { args: { level: "high", disabled: true } };

export const MenuOpen: Story = {
	args: { level: "high" },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		const menu = await within(document.body).findByRole("menu");
		await waitFor(() => expect(menu).toBeVisible());
		await expect(within(menu).getAllByRole("menuitem")).toHaveLength(5);
	},
};

export const SelectsLevel: Story = {
	args: { level: "low" },
	decorators: [
		(Story) => (
			<div className="px-24 pt-12">
				<Story />
			</div>
		),
	],
	render: function SelectsLevelStory(args) {
		const [level, setLevel] = useState(args.level);
		return (
			<ThinkingToggle
				{...args}
				level={level}
				onLevelChange={(next) => {
					setLevel(next);
					args.onLevelChange(next);
				}}
			/>
		);
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		const menu = await within(document.body).findByRole("menu");
		await userEvent.click(
			within(menu).getByRole("menuitem", { name: /Thorough reasoning effort/ }),
		);
		await expect(args.onLevelChange).toHaveBeenCalledWith("high");
		await waitFor(() =>
			expect(within(document.body).queryByRole("menu")).toBeNull(),
		);
		await expect(within(canvasElement).getByRole("button")).toHaveTextContent(
			"High",
		);
	},
};
