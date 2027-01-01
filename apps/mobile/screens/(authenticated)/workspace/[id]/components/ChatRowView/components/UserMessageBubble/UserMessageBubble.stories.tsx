import type { Meta, StoryObj } from "@storybook/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { View } from "react-native";
import { action } from "storybook/actions";
import { SCREENSHOT_IMAGE } from "@/.rnstorybook/fixtures/images";
import { UserMessageBubble } from "./UserMessageBubble";

const PASTED_LOG = [
	'error: script "typecheck" exited with code 2',
	"apps/mobile/hooks/useCloudWorkspaceActions/useCloudWorkspaceActions.ts(58,7): error TS2345",
	"  Argument of type 'string | null' is not assignable to parameter of type 'string'.",
	"apps/mobile/hooks/useCloudWorkspaces/useCloudWorkspaces.ts(31,3): error TS2322",
	"  Type 'undefined' is not assignable to type 'string | null'.",
].join("\n");

const HOST_URL = "http://localhost:4879";

const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			gcTime: Number.POSITIVE_INFINITY,
			staleTime: Number.POSITIVE_INFINITY,
		},
	},
});
queryClient.setQueryData(
	["attachment-file", HOST_URL, "image-ready"],
	SCREENSHOT_IMAGE,
);
void queryClient.prefetchQuery({
	queryKey: ["attachment-file", HOST_URL, "image-loading"],
	queryFn: () => new Promise<string>(() => {}),
});

const attachment = (attachmentId: string, name: string, mimeType: string) => ({
	type: "attachment" as const,
	attachmentId,
	name,
	mimeType,
});

const text = (value: string) => [{ type: "text" as const, text: value }];

const meta = {
	title: "workspace/UserMessageBubble",
	component: UserMessageBubble,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<QueryClientProvider client={queryClient}>
				<View className="w-full px-4">
					<Story />
				</View>
			</QueryClientProvider>
		),
	],
	args: {
		content: text("Hide archived workspaces from the list endpoint."),
		harness: "claude-code",
	},
} satisfies Meta<typeof UserMessageBubble>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Holding it offers Copy; the web shows the button instead. */
export const Default: Story = {};

/** An all-text message in a chat that can rewind also offers Edit. */
export const Editable: Story = { args: { onEdit: action("edit") } };

/** A tap opens the address; holding it opens the link menu, not the message menu. */
export const WithLink: Story = {
	args: {
		content: text(
			"The label rules are in https://example.com/docs, please follow them.",
		),
	},
};

export const LongText: Story = {
	args: {
		content: text(
			"The home list still shows archived cloud workspaces for a second after you archive one. Find where the list query and the realtime patch disagree, fix it at the source, and add one regression test. Do not touch the archived list.",
		),
	},
};

/** A paste sent by an older build, as a card that opens. */
export const PastedText: Story = {
	args: {
		content: text(
			`Fix these errors\n<pasted_text lines="5">\n${PASTED_LOG}\n</pasted_text>`,
		),
	},
};

/** In the outbox, dimmed until the host has it. */
export const Sending: Story = {
	args: {
		pending: {
			failed: false,
			onRetry: action("retry"),
			onDiscard: action("discard"),
		},
	},
};

export const NotSent: Story = {
	args: {
		pending: {
			failed: true,
			onRetry: action("retry"),
			onDiscard: action("discard"),
		},
	},
};

/** A block the harness injected reads as a system line. */
export const HarnessNote: Story = {
	args: {
		content: text(
			'<task-notification><summary>Agent "Review the migration" finished</summary><duration_ms>17000</duration_ms></task-notification>',
		),
	},
};

export const Automation: Story = {
	args: {
		content: text(
			[
				"<automation_trigger_info>",
				JSON.stringify(
					{
						automationId: "daily-review",
						triggerId: null,
						triggerContext: {
							schedule: { scheduledFor: "2026-12-07T12:00:00Z" },
						},
					},
					null,
					2,
				),
				"</automation_trigger_info>",
				"<timestamp>Mon, 07 Dec 2026 12:00:00 GMT</timestamp>",
				"",
				'<quoted_reply lines="1">',
				"Start with the release notes.",
				"</quoted_reply>",
				"",
				"Summarize yesterday’s changes.",
			].join("\n"),
		),
	},
};

export const WithImage: Story = {
	args: {
		hostUrl: HOST_URL,
		content: [
			attachment("image-ready", "home-list.png", "image/png"),
			...text("The archived row is still in this list."),
		],
	},
};

/** The image is still on its way from the host. */
export const ImageLoading: Story = {
	args: {
		hostUrl: HOST_URL,
		content: [
			attachment("image-loading", "home-list.png", "image/png"),
			...text("The archived row is still in this list."),
		],
	},
};

/** Files with no text. An image whose host is unknown is a file card too. */
export const FilesOnly: Story = {
	args: {
		content: [
			attachment(
				"file-1",
				"cloud-workspace-lifecycle-review-2026-11.pdf",
				"application/pdf",
			),
			attachment("file-2", "typecheck.log", "text/plain"),
			attachment("file-3", "home-list.png", "image/png"),
		],
	},
};
