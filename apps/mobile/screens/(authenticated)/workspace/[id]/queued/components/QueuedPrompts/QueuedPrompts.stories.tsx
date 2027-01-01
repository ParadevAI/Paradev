import type { Meta, StoryObj } from "@storybook/react-native";
import type { UserMessage } from "@superset/chat/protocol";
import { View } from "react-native";
import { action } from "storybook/actions";
import { QueuedPrompts } from "./QueuedPrompts";

function prompt(id: string, text: string): UserMessage {
	return {
		id,
		kind: "user_message",
		startedAtMs: 1_780_412_400_000,
		queued: true,
		content: [{ type: "text", text }],
	};
}

const PROMPTS = [
	prompt("queued-1", "Now add a regression test for the archived filter."),
	prompt(
		"queued-2",
		"After that, run the mobile typecheck and fix anything it finds in the cloud workspace hooks. Keep the change small and do not touch the archived list screen.",
	),
];

const PASTED = prompt(
	"queued-paste",
	`<pasted_text lines="3">\nerror TS2345: Argument of type 'string | null' is not assignable to parameter of type 'string'.\n  at useCloudWorkspaceActions.ts:58:7\n  at useCloudWorkspaces.ts:31:3\n</pasted_text>`,
);

const ATTACHMENT_ONLY: UserMessage = {
	...prompt("queued-attachment", ""),
	content: [
		{
			type: "attachment",
			attachmentId: "attachment-1",
			name: "home-list.png",
			mimeType: "image/png",
		},
	],
};

const meta = {
	title: "workspace/QueuedPrompts",
	component: QueuedPrompts,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		prompts: PROMPTS,
		paused: false,
		actionable: true,
		onSteer: action("send now"),
		onRemove: action("delete"),
		onEditingChange: action("editing"),
		onEditorLayout: () => {},
		onUpdate: async (item, text) => {
			action("save")(item.id, text);
			return true;
		},
		onClear: action("clear all"),
		onResume: action("resume"),
	},
} satisfies Meta<typeof QueuedPrompts>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const PausedByInterrupt: Story = { args: { paused: true } };

export const PausedByShutdown: Story = {
	args: { paused: true, pausedByShutdown: true },
};

/** A paste with no text of its own shows its first line and line count. */
export const PastedText: Story = { args: { prompts: [PASTED, ...PROMPTS] } };

/** The host cannot steer or edit the queue: no buttons. */
export const ReadOnly: Story = { args: { actionable: false, paused: true } };

export const PausedByRecovery: Story = {
	args: { paused: true, pausedByRecovery: true },
};

export const PausedByLimit: Story = {
	args: { paused: true, pausedByLimit: true },
};

/** A prompt with only a file shows the file name. */
export const AttachmentOnly: Story = {
	args: { prompts: [ATTACHMENT_ONLY, ...PROMPTS] },
};

export const WithAttachments: Story = {
	args: {
		prompts: [
			{
				...prompt("queued-files", "Match the spacing in these screenshots."),
				content: [
					{ type: "text", text: "Match the spacing in these screenshots." },
					...ATTACHMENT_ONLY.content,
					{
						type: "attachment",
						attachmentId: "attachment-2",
						name: "queue-sheet.png",
						mimeType: "image/png",
					},
				],
			},
			...PROMPTS,
		],
	},
};
