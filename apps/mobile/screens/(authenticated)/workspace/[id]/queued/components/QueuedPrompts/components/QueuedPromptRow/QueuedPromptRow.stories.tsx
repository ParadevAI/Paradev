import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { QueuedPromptRow } from "./QueuedPromptRow";

const meta = {
	title: "workspace/QueuedPromptRow",
	component: QueuedPromptRow,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		prompt: {
			id: "queued-1",
			kind: "user_message",
			startedAtMs: 1_780_412_400_000,
			queued: true,
			content: [
				{ type: "text", text: "Match the spacing in this screenshot." },
				{
					type: "attachment",
					attachmentId: "attachment-1",
					name: "home-list.png",
					mimeType: "image/png",
				},
			],
		},
		actionable: true,
		onSteer: action("send now"),
		onRemove: action("delete"),
		onEditingChange: action("editing"),
		onEditorLayout: () => {},
		onUpdate: async (prompt, text): Promise<boolean> => {
			action("save")(prompt.id, text);
			return true;
		},
	},
} satisfies Meta<typeof QueuedPromptRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Tap the pencil to edit the text in place. */
export const Default: Story = {};

/** The host did not take the new text: the editor keeps it. */
export const SaveFails: Story = { args: { onUpdate: async () => false } };

export const ReadOnly: Story = { args: { actionable: false } };
