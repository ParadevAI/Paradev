import type { Meta, StoryObj } from "@storybook/react-vite";
import { CopyIcon, RefreshCwIcon, ThumbsUpIcon } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	Message,
	MessageAction,
	MessageActions,
	MessageAttachment,
	MessageAttachments,
	MessageBranch,
	MessageBranchContent,
	MessageBranchNext,
	MessageBranchPage,
	MessageBranchPrevious,
	MessageBranchSelector,
	MessageContent,
	MessageResponse,
	MessageToolbar,
} from "./message";

const SCREENSHOT = `data:image/svg+xml;utf8,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#0f172a"/><rect x="16" y="16" width="48" height="168" rx="6" fill="#1e293b"/><rect x="76" y="16" width="108" height="24" rx="6" fill="#1e293b"/><rect x="76" y="52" width="108" height="132" rx="6" fill="#334155"/><path d="M88 164l24-36 20 18 28-44 16 62z" fill="#38bdf8"/></svg>',
)}`;

const ANSWER_MD = `The drag is slow because \`persistTabOrder\` runs on every pointer move.

### What I changed

1. Debounced the disk write by 250 ms.
2. Kept the in-memory order immediate, so the tabs still follow the pointer.
3. Flushed the pending write when the window loses focus.

\`\`\`ts
const persistTabOrder = debounce((order: string[]) => {
	window.electron.store.set("tabs.order", order);
}, 250);
\`\`\`

| Workspace | Before | After |
| --- | --- | --- |
| 12 tabs | 41 fps | 60 fps |
| 80 tabs | 9 fps | 58 fps |

Run \`bun test apps/desktop/src/renderer/stores/tabs.test.ts\` to check it.`;

const STREAMING_MD = `The drag is slow because \`persistTabOrder\` runs on every pointer move.

### What I changed

1. Debounced the disk write by 250 ms.
2. Kept the in-memory order immediate, so the tabs still`;

const meta = {
	title: "AI Elements/Message",
	component: Message,
	args: { from: "assistant" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Message>;

export default meta;
type Story = StoryObj<typeof meta>;

export const User: Story = {
	args: { from: "user" },
	render: (args) => (
		<Message {...args}>
			<MessageContent>
				The tab drag feels slow on large workspaces. Can you find out why?
			</MessageContent>
		</Message>
	),
};

export const UserLongText: Story = {
	args: { from: "user" },
	render: (args) => (
		<Message {...args}>
			<MessageContent>
				When I drag a tab in a workspace with about 80 tabs, the tab lags behind
				the pointer and the fan starts. It is fine with 10 tabs. I think it
				started after the tab order moved to the persisted store, but I did not
				bisect it. Please profile a drag, tell me where the time goes, and fix
				it without changing how the order is stored on disk.
			</MessageContent>
		</Message>
	),
};

export const UserWithAttachments: Story = {
	args: { from: "user" },
	render: (args) => (
		<Message {...args}>
			<MessageAttachments>
				<MessageAttachment
					data={{
						type: "file",
						filename: "tab-drag-profile.png",
						mediaType: "image/svg+xml",
						url: SCREENSHOT,
					}}
					onRemove={fn()}
				/>
				<MessageAttachment
					data={{
						type: "file",
						filename: "drag-trace.json",
						mediaType: "application/json",
						url: "data:application/json;base64,e30=",
					}}
				/>
			</MessageAttachments>
			<MessageContent>
				Here is the profile and the trace of one slow drag.
			</MessageContent>
		</Message>
	),
};

export const AssistantMarkdown: Story = {
	render: (args) => (
		<Message {...args}>
			<MessageContent>
				<MessageResponse>{ANSWER_MD}</MessageResponse>
			</MessageContent>
		</Message>
	),
	play: async ({ canvasElement }) => {
		await expect(await within(canvasElement).findByRole("table")).toBeVisible();
	},
};

export const AssistantStreaming: Story = {
	render: (args) => (
		<Message {...args}>
			<MessageContent>
				<MessageResponse isAnimating>{STREAMING_MD}</MessageResponse>
			</MessageContent>
		</Message>
	),
};

export const WithActions: Story = {
	render: (args) => (
		<Message {...args}>
			<MessageContent>
				<MessageResponse>
					All 14 tests pass. I added one test for the flush on blur.
				</MessageResponse>
			</MessageContent>
			<MessageActions>
				<MessageAction onClick={fn()} tooltip="Copy">
					<CopyIcon className="size-3.5" />
				</MessageAction>
				<MessageAction onClick={fn()} tooltip="Retry">
					<RefreshCwIcon className="size-3.5" />
				</MessageAction>
				<MessageAction label="Good response" onClick={fn()}>
					<ThumbsUpIcon className="size-3.5" />
				</MessageAction>
			</MessageActions>
		</Message>
	),
};

const SECOND_BRANCH =
	"Write the order only in onDragEnd. This is simpler, and a crash in the middle of a drag loses nothing either way.";

const BRANCHES = [
	"Debounce the write by 250 ms and flush it when the window loses focus.",
	SECOND_BRANCH,
	"Move the write to a worker. This keeps every intermediate order, at the cost of a new message channel.",
];

export const Branches: Story = {
	render: (args) => (
		<MessageBranch onBranchChange={fn()}>
			<MessageBranchContent>
				{BRANCHES.map((text) => (
					<Message {...args} key={text}>
						<MessageContent>{text}</MessageContent>
					</Message>
				))}
			</MessageBranchContent>
			<MessageToolbar>
				<MessageBranchSelector>
					<MessageBranchPrevious />
					<MessageBranchPage />
					<MessageBranchNext />
				</MessageBranchSelector>
			</MessageToolbar>
		</MessageBranch>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("1 of 3")).toBeVisible();
	},
};

export const SecondBranch: Story = {
	...Branches,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Next branch" }),
		);
		await expect(await canvas.findByText("2 of 3")).toBeVisible();
		await expect(canvas.getByText(SECOND_BRANCH)).toBeVisible();
	},
};
