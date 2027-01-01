import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ComposerEditBar } from "./ComposerEditBar";

const meta = {
	title: "modules/ComposerEditBar",
	component: ComposerEditBar,
	parameters: { fullBleed: true },
	args: {
		edit: {
			title: "Editing message",
			note: "Later messages are removed.",
			cancelLabel: "Cancel edit",
		},
		onCancel: action("cancel"),
	},
} satisfies Meta<typeof ComposerEditBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const German: Story = {
	args: {
		edit: {
			title: "Nachricht wird bearbeitet",
			note: "Spätere Nachrichten werden entfernt.",
			cancelLabel: "Bearbeitung abbrechen",
		},
	},
};

/** While the edit is sent. */
export const Disabled: Story = { args: { disabled: true } };
