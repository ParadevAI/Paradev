import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { Composer } from "./Composer";
import type { ComposerEdit } from "./Composer.types";

const EDIT: ComposerEdit = {
	id: "message",
	text: "Fix the checkout error and add a test for it.",
	title: "Editing message",
	note: "Later messages are removed.",
	cancelLabel: "Cancel edit",
	saveLabel: "Save edit",
};

const meta = {
	title: "modules/Composer",
	component: Composer,
	parameters: { fullBleed: true },
	args: {
		backdrop: "passthrough",
		placeholder: "Type a message...",
		onSubmit: action("submit"),
		onAttachmentsPress: action("attachments"),
		onEditChange: action("edit change"),
		onEditSubmit: action("edit submit"),
		onEditCancel: action("edit cancel"),
	},
	render: (args) => (
		<View className="h-96">
			<Composer {...args} />
		</View>
	),
} satisfies Meta<typeof Composer>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Draft: Story = {
	args: { initialDraft: "Also check the refund path." },
};

export const Editing: Story = { args: { edit: EDIT, showAttachments: false } };

/** Save is off. */
export const EditingEmpty: Story = {
	args: { edit: { ...EDIT, text: "" }, showAttachments: false },
};

export const SavingEdit: Story = {
	args: { edit: EDIT, showAttachments: false, isSending: true },
};
