import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ValueMenu } from "./index";

const ITEMS = [
	{ key: "view", label: "Can view", onSelect: action("view") },
	{
		key: "comment",
		label: "Can comment",
		checked: true,
		onSelect: action("comment"),
	},
	{ key: "edit", label: "Can edit", onSelect: action("edit") },
];

const meta = {
	title: "shared/ValueMenu",
	component: ValueMenu,
	args: {
		label: "Can comment",
		a11yLabel: "Access for this person",
		items: ITEMS,
	},
} satisfies Meta<typeof ValueMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** As the invite screen draws a pick's role. */
export const UpDownChevron: Story = { args: { size: 14, chevron: "upDown" } };

export const Foreground: Story = {
	args: { tone: "foreground", weight: "semibold", size: 15, chevron: "right" },
};

export const Ellipsis: Story = {
	args: { label: undefined, a11yLabel: "More options for Diego Alvarez" },
};

export const Disabled: Story = { args: { disabled: true } };
