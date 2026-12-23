import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ComposerDictationPill } from "./ComposerDictationPill";

const meta = {
	title: "modules/ComposerDictationPill",
	component: ComposerDictationPill,
	args: {
		level: 0.6,
		stopLabel: "Stop dictation",
		onStop: action("stop"),
	},
} satisfies Meta<typeof ComposerDictationPill>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Speaking: Story = {};

export const Silent: Story = { args: { level: 0 } };

export const Loud: Story = { args: { level: 1 } };
