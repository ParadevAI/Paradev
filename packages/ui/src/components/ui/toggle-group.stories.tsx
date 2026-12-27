import type { Meta, StoryObj } from "@storybook/react-vite";
import { Columns2Icon, ListIcon, Rows2Icon } from "lucide-react";
import { expect, userEvent, within } from "storybook/test";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

const meta = {
	title: "UI/ToggleGroup",
	component: ToggleGroup,
	args: { type: "single", defaultValue: "split" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ToggleGroup>;

export default meta;
type Story = StoryObj<typeof ToggleGroup>;

function DiffViewItems() {
	return (
		<>
			<ToggleGroupItem value="split" aria-label="Split diff">
				<Columns2Icon />
			</ToggleGroupItem>
			<ToggleGroupItem value="unified" aria-label="Unified diff">
				<Rows2Icon />
			</ToggleGroupItem>
			<ToggleGroupItem value="files" aria-label="File list">
				<ListIcon />
			</ToggleGroupItem>
		</>
	);
}

export const Single: Story = {
	render: (args) => (
		<ToggleGroup {...args}>
			<DiffViewItems />
		</ToggleGroup>
	),
};

export const Outline: Story = {
	args: { variant: "outline" },
	render: Single.render,
	play: async ({ canvasElement }) => {
		const group = within(canvasElement).getByRole("group");
		await expect(getComputedStyle(group).boxShadow).not.toBe("none");
	},
};

export const OutlineSmall: Story = {
	args: { variant: "outline", size: "sm" },
	render: Single.render,
};

export const OutlineLarge: Story = {
	args: { variant: "outline", size: "lg" },
	render: Single.render,
};

export const Spaced: Story = {
	args: { variant: "outline", spacing: 2 },
	render: Single.render,
};

export const Multiple: Story = {
	args: {
		type: "multiple",
		variant: "outline",
		defaultValue: ["open", "draft"],
	},
	render: (args) => (
		<ToggleGroup {...args}>
			<ToggleGroupItem value="open">Open</ToggleGroupItem>
			<ToggleGroupItem value="draft">Draft</ToggleGroupItem>
			<ToggleGroupItem value="merged">Merged</ToggleGroupItem>
			<ToggleGroupItem value="closed">Closed</ToggleGroupItem>
		</ToggleGroup>
	),
};

export const DisabledGroup: Story = {
	args: { variant: "outline", disabled: true },
	render: Single.render,
};

export const DisabledItem: Story = {
	args: { variant: "outline", defaultValue: "day" },
	render: (args) => (
		<ToggleGroup {...args}>
			<ToggleGroupItem value="day">Day</ToggleGroupItem>
			<ToggleGroupItem value="week">Week</ToggleGroupItem>
			<ToggleGroupItem value="month" disabled>
				Month
			</ToggleGroupItem>
		</ToggleGroup>
	),
};

export const SelectAnother: Story = {
	args: { variant: "outline" },
	render: Single.render,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("radio", { name: "Unified diff" }));
		await expect(
			canvas.getByRole("radio", { name: "Unified diff" }),
		).toBeChecked();
		await expect(
			canvas.getByRole("radio", { name: "Split diff" }),
		).not.toBeChecked();
	},
};
