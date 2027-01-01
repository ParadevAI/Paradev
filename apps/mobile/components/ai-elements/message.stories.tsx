import type { Meta, StoryObj } from "@storybook/react-native";
import { CopyIcon, RefreshCwIcon, ThumbsUpIcon } from "lucide-react-native";
import { View } from "react-native";
import {
	Message,
	MessageAction,
	MessageActions,
	MessageContent,
	MessageResponse,
} from "@/components/ai-elements/message";
import {
	type MessageWorkspace,
	MessageWorkspaceProvider,
} from "@/components/ai-elements/message-workspace";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

const ASSISTANT_MARKDOWN = `Here's how **stick-to-bottom** works:

1. Track the distance from the bottom on every scroll event
2. Re-pin when new content arrives within the threshold

\`\`\`ts
const distanceFromBottom =
	contentSize.height - layoutMeasurement.height - contentOffset.y;
\`\`\`

> The list only re-pins while you're near the bottom, so scrolling up to read history is never interrupted.

| Prop | Default |
| --- | --- |
| \`maintainScrollAtEndThreshold\` | 0.15 |
| \`recycleItems\` | false |
`;

const STRUCTURED_MARKDOWN = `# Relay reconnect

## What changed

The client now retries with ~~a fixed delay~~ *exponential backoff*. See the [relay docs](https://docs.paradev.com/relay).

- Retry policy
  - Starts at 500 ms
  - Stops at 30 s
- Heartbeat every 15 s

---

### Left to do

- [x] Add the backoff
- [ ] Update the release notes
`;

const WIDE_MARKDOWN = `| Package | Before | After | Owner | Notes |
| --- | --- | --- | --- | --- |
| \`@superset/host-service\` | 412 ms | 188 ms | Platform | Git reads moved off the event loop |
| \`@superset/chat-ui\` | 96 ms | 91 ms | Chat | No change in behavior |

\`\`\`bash
bun run --cwd apps/mobile storybook-generate && bunx tsc --noEmit --project apps/mobile/tsconfig.json
\`\`\`
`;

const PARTIAL_MARKDOWN = `The reconnect loop never resets its counter, so the **delay keeps gro`;

const PARTIAL_CODE_MARKDOWN = `Reset the counter when the socket opens:

\`\`\`ts
socket.onopen = () => {
	attempt = 0;`;

const LINKS_MARKDOWN = `The fix is in \`src/relay/reconnect.ts:42\`, and \`process.env\` is unchanged. See [the test](src/relay/reconnect.test.ts#L10) and [the pull request](https://github.com/paradevai/paradev/pull/12).

![Reconnect banner](./out/banner.png)
`;

const BANNER_IMAGE =
	"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAH0lEQVR4nGNITvsIRHKa1kCEzGbAKYEpBGHjlqCDHQDa/UeBkkPfygAAAABJRU5ErkJggg==";

const WORKSPACE: MessageWorkspace = {
	workspaceId: "ws-1",
	inSheet: false,
	isFocused: () => true,
	repo: { owner: "paradevai", name: "paradev" },
	hostStatus: "ready",
	loadImage: async () => BANNER_IMAGE,
	locateFile: async (path) => ({
		resolvedPath: `/workspace/${path}`,
		isDirectory: false,
	}),
};

const meta = {
	title: "ai-elements/Message",
	component: Message,
} satisfies Meta<typeof Message>;

export default meta;

type Story = StoryObj<typeof meta>;

export const UserMessage: Story = {
	args: { from: "user" },
	render: (args) => (
		<View className="w-full">
			<Message {...args}>
				<MessageContent>
					<Text>
						Can you explain how the conversation list stays pinned to the bottom
						while streaming?
					</Text>
				</MessageContent>
			</Message>
		</View>
	),
};

export const AssistantMarkdown: Story = {
	args: { from: "assistant" },
	render: (args) => (
		<View className="w-full">
			<Message {...args}>
				<MessageContent>
					<MessageResponse>{ASSISTANT_MARKDOWN}</MessageResponse>
				</MessageContent>
			</Message>
		</View>
	),
};

export const WithActions: Story = {
	args: { from: "assistant" },
	render: (args) => (
		<View className="w-full">
			<Message {...args}>
				<MessageContent>
					<MessageResponse>
						Sure — the scroll button only appears once you scroll away from the
						bottom.
					</MessageResponse>
				</MessageContent>
				<MessageActions>
					<MessageAction label="Copy" tooltip="Copy">
						<Icon as={CopyIcon} className="size-4 text-muted-foreground" />
					</MessageAction>
					<MessageAction label="Retry" tooltip="Retry">
						<Icon as={RefreshCwIcon} className="size-4 text-muted-foreground" />
					</MessageAction>
					<MessageAction label="Good response">
						<Icon as={ThumbsUpIcon} className="size-4 text-muted-foreground" />
					</MessageAction>
				</MessageActions>
			</Message>
		</View>
	),
};

export const HeadingsListsAndLinks: Story = {
	args: { from: "assistant" },
	render: (args) => (
		<View className="w-full">
			<Message {...args}>
				<MessageContent>
					<MessageResponse>{STRUCTURED_MARKDOWN}</MessageResponse>
				</MessageContent>
			</Message>
		</View>
	),
};

export const WideTableAndCode: Story = {
	args: { from: "assistant" },
	render: (args) => (
		<View className="w-full">
			<Message {...args}>
				<MessageContent>
					<MessageResponse>{WIDE_MARKDOWN}</MessageResponse>
				</MessageContent>
			</Message>
		</View>
	),
};

/** Bold text that is not closed yet draws bold, without its asterisks. */
export const StreamingUnclosedBold: Story = {
	args: { from: "assistant" },
	render: (args) => (
		<View className="w-full">
			<Message {...args}>
				<MessageContent>
					<MessageResponse streaming>{PARTIAL_MARKDOWN}</MessageResponse>
				</MessageContent>
			</Message>
		</View>
	),
};

export const StreamingUnclosedCode: Story = {
	args: { from: "assistant" },
	render: (args) => (
		<View className="w-full">
			<Message {...args}>
				<MessageContent>
					<MessageResponse streaming>{PARTIAL_CODE_MARKDOWN}</MessageResponse>
				</MessageContent>
			</Message>
		</View>
	),
};

/** Inside a workspace: file paths are links and its images load. */
export const WorkspaceLinks: Story = {
	args: { from: "assistant" },
	render: (args) => (
		<View className="w-full p-4">
			<MessageWorkspaceProvider value={WORKSPACE}>
				<Message {...args}>
					<MessageContent>
						<MessageResponse>{LINKS_MARKDOWN}</MessageResponse>
					</MessageContent>
				</Message>
			</MessageWorkspaceProvider>
		</View>
	),
};
