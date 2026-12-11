import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { AnchorLineRow } from "./AnchorLineRow";

const meta = {
	title: "workspace/AnchorLineRow",
	component: AnchorLineRow,
	parameters: { fullBleed: true },
	args: {
		type: "add",
		lineNumber: 42,
		text: '	if (!name) return "";',
	},
	render: (args) => (
		<View className="border-border mx-3 overflow-hidden rounded-xl border">
			<AnchorLineRow {...args} />
		</View>
	),
} satisfies Meta<typeof AnchorLineRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Added: Story = {};

export const Removed: Story = {
	args: { type: "del", lineNumber: 41, text: '	return name.split(" ")' },
};

export const Unchanged: Story = {
	args: { type: "context", lineNumber: 40, text: "	const parts = [];" },
};

/** Syntax colours replace the add/remove text colour. */
export const SyntaxHighlighted: Story = {
	args: {
		tokens: [
			{ content: "	if ", color: "#c678dd" },
			{ content: "(!name) " },
			{ content: "return ", color: "#c678dd" },
			{ content: '""', color: "#98c379" },
			{ content: ";" },
		],
	},
};

/** A long line wraps instead of being cut. */
export const LongLineWraps: Story = {
	args: {
		text: '	throw new Error("The relay closed the connection before the host answered. Check that the host is online and try again.");',
	},
};
