import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { THEME } from "@/lib/theme";
import { SymbolButtonGlyph } from "./SymbolButtonGlyph";

const meta = {
	title: "modules/SymbolButtonGlyph",
	component: SymbolButtonGlyph,
	args: {
		systemImage: "magnifyingglass",
		size: 17,
		tint: THEME.dark.foreground,
	},
	render: (args) => (
		<View className="size-10">
			<SymbolButtonGlyph {...args} />
		</View>
	),
} satisfies Meta<typeof SymbolButtonGlyph>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Disabled: Story = { args: { enabled: false } };
