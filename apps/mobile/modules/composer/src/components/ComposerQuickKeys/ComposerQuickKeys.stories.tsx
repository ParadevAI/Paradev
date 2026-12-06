import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type { ComposerQuickKey } from "../../Composer.types";
import { ComposerQuickKeys } from "./ComposerQuickKeys";

const KEYS: ComposerQuickKey[] = [
	{ id: "esc", label: "esc" },
	{ id: "enter", symbol: "return" },
	{ id: "tab", label: "tab" },
	{ id: "shift-tab", label: "⇧tab" },
	{ id: "divider-keys", divider: true },
	{ id: "up", symbol: "arrow.up" },
	{ id: "down", symbol: "arrow.down" },
	{ id: "left", symbol: "arrow.left" },
	{ id: "right", symbol: "arrow.right" },
	{ id: "divider-arrows", divider: true },
	{ id: "ctrl-c", label: "^C" },
];

const meta = {
	title: "modules/ComposerQuickKeys",
	component: ComposerQuickKeys,
	parameters: { fullBleed: true },
	args: {
		keys: KEYS,
		onPress: action("key"),
		onAction: action("action"),
	},
	render: (args) => (
		<View className="px-3">
			<ComposerQuickKeys {...args} />
		</View>
	),
} satisfies Meta<typeof ComposerQuickKeys>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithPullRequestAction: Story = {
	args: {
		action: {
			symbol: "arrow.triangle.pull",
			tint: "open",
			label: "Pull request",
		},
	},
};

export const MergedPullRequestAction: Story = {
	args: {
		action: {
			symbol: "arrow.triangle.merge",
			tint: "merged",
			label: "Pull request",
		},
	},
};

/** The action with the keys away still draws its row. */
export const ActionOnly: Story = {
	args: {
		keys: [],
		action: {
			symbol: "arrow.triangle.pull",
			tint: "draft",
			label: "Pull request",
		},
	},
};
