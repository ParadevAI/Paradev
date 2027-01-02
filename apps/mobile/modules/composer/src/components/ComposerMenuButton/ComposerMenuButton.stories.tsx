import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ComposerMenuButton } from "./ComposerMenuButton";

const meta = {
	title: "modules/ComposerMenuButton",
	component: ComposerMenuButton,
	args: { option: { id: "opus", label: "Opus" }, onPress: action("press") },
} satisfies Meta<typeof ComposerMenuButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A header chip for a project without a logo. */
export const Project: Story = {
	args: {
		plain: true,
		option: { id: "project", label: "relay-api", avatar: true },
	},
};

export const LongLabel: Story = {
	args: {
		plain: true,
		option: {
			id: "environment",
			label: "Integration tests with Postgres and Redis",
		},
	},
};
