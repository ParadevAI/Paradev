import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { THEME } from "@/lib/theme";
import { SymbolButton } from "./SymbolButton";

const meta = {
	title: "modules/SymbolButton",
	component: SymbolButton,
	args: {
		systemImage: "hand.thumbsup",
		size: 17,
		tint: THEME.dark.mutedForeground,
		accessibilityLabel: "Looks good",
		style: { width: 40, height: 40 },
		onPress: action("press"),
	},
} satisfies Meta<typeof SymbolButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Tinted: Story = {
	args: { systemImage: "trash", tint: THEME.dark.destructive },
};

export const Disabled: Story = { args: { enabled: false } };

export const WithMenu: Story = {
	args: {
		systemImage: "ellipsis",
		accessibilityLabel: "Quick feedback",
		items: [
			{
				id: "clarify",
				title: "Clarify this",
				systemImage: "questionmark.circle",
			},
			{ id: "tests", title: "Needs tests", systemImage: "testtube.2" },
			{
				id: "alternatives",
				title: "Consider alternatives",
				systemImage: "shuffle",
			},
			{ id: "scope", title: "Out of scope", systemImage: "nosign" },
		],
		onSelect: action("select"),
	},
};
