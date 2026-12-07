import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import type { ComposerModeOption } from "../../Composer.types";
import { ComposerModeMenu } from "./index";

const MODES: ComposerModeOption[] = [
	{ id: "default", label: "Ask before edits", symbol: "hand.raised" },
	{ id: "acceptEdits", label: "Accept edits", symbol: "pencil" },
	{ id: "plan", label: "Plan mode", symbol: "list.bullet.clipboard" },
	{ id: "bypassPermissions", label: "Bypass permissions", symbol: "bolt" },
];

const meta = {
	title: "modules/ComposerModeMenu",
	component: ComposerModeMenu,
	args: {
		options: MODES,
		selectedId: "default",
		onSelect: action("select"),
	},
} satisfies Meta<typeof ComposerModeMenu>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const PlanMode: Story = { args: { selectedId: "plan" } };

export const BypassPermissions: Story = {
	args: { selectedId: "bypassPermissions" },
};
