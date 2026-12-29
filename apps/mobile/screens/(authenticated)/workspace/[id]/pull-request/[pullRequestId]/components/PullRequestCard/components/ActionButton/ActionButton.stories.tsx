import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ActionButton } from "./ActionButton";

const meta = {
	title: "pull-request/ActionButton",
	component: ActionButton,
	args: { action: "merge", label: "Merge", onPress: action("press") },
} satisfies Meta<typeof ActionButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Merge: Story = {};

export const Merging: Story = { args: { busy: true } };

/** Hands the work to the agent. */
export const Agent: Story = {
	args: { action: "ask-fix-checks", label: "Fix Checks with Agent" },
};

export const Neutral: Story = {
	args: { action: "mark-ready", label: "Mark Ready for Review" },
};

export const NeutralBusy: Story = {
	args: { action: "mark-ready", label: "Mark Ready for Review", busy: true },
};
