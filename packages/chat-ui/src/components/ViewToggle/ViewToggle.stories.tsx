import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { ViewToggle } from "./ViewToggle";

const meta = {
	title: "Chat/ViewToggle",
	component: ViewToggle,
	args: {
		label: "View",
		options: [
			{ value: "code", label: "Code" },
			{ value: "diagram", label: "Diagram" },
		],
		value: "diagram",
		onChange: fn(),
	},
	decorators: [
		(Story) => (
			<div className="flex bg-background p-8 text-sm text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ViewToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SecondSelected: Story = {};

export const FirstSelected: Story = {
	args: { value: "code" },
};

export const LongLabels: Story = {
	args: {
		options: [
			{ value: "code", label: "Quelltext anzeigen" },
			{ value: "diagram", label: "Vorschau der Seite" },
		],
	},
};

export const SwitchesView: Story = {
	args: { value: "code" },
	render: function SwitchesViewStory(args) {
		const [value, setValue] = useState(args.value);
		return (
			<ViewToggle
				{...args}
				onChange={(next) => {
					setValue(next);
					args.onChange(next);
				}}
				value={value}
			/>
		);
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Diagram" }));
		await expect(args.onChange).toHaveBeenCalledWith("diagram");
		await expect(
			canvas.getByRole("button", { name: "Diagram" }),
		).toHaveAttribute("aria-pressed", "true");
		await expect(canvas.getByRole("button", { name: "Code" })).toHaveAttribute(
			"aria-pressed",
			"false",
		);
	},
};
