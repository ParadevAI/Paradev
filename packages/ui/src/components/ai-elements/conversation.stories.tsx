import type { Meta, StoryObj } from "@storybook/react-vite";
import { MessagesSquareIcon } from "lucide-react";
import { expect, waitFor, within } from "storybook/test";
import {
	Conversation,
	ConversationContent,
	ConversationEmptyState,
	ConversationLoadingState,
	ConversationScrollButton,
} from "./conversation";
import { Message, MessageContent } from "./message";

const TURNS: { id: string; from: "user" | "assistant"; text: string }[] = [
	{
		id: "u1",
		from: "user",
		text: "The tab drag feels slow on large workspaces. Can you find out why?",
	},
	{
		id: "a1",
		from: "assistant",
		text: "I read apps/desktop/src/renderer/stores/tabs.ts. The store writes the tab order to disk on every drag event, about 60 times a second.",
	},
	{
		id: "u2",
		from: "user",
		text: "Makes sense. Debounce the write, but keep the order in memory immediate.",
	},
	{
		id: "a2",
		from: "assistant",
		text: "Done. persistTabOrder is now debounced by 250 ms and flushes when the window loses focus, so a quit does not drop the last order.",
	},
	{ id: "u3", from: "user", text: "Did the drag-and-drop tests pass?" },
	{
		id: "a3",
		from: "assistant",
		text: "Yes. 14 tests pass in apps/desktop/src/renderer/stores/tabs.test.ts. I added one test for the flush on blur.",
	},
	{ id: "u4", from: "user", text: "Open a pull request for it." },
	{
		id: "a4",
		from: "assistant",
		text: 'I opened the pull request "fix(desktop): debounce tab order writes during a drag". CI is running.',
	},
];

const meta = {
	title: "AI Elements/Conversation",
	component: Conversation,
	args: { children: null },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto flex h-96 max-w-2xl flex-col rounded-lg border">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Conversation>;

export default meta;
type Story = StoryObj<typeof meta>;

function Transcript({ count }: { count: number }) {
	return (
		<Conversation>
			<ConversationContent>
				{TURNS.slice(0, count).map((turn) => (
					<Message from={turn.from} key={turn.id}>
						<MessageContent>{turn.text}</MessageContent>
					</Message>
				))}
			</ConversationContent>
			<ConversationScrollButton />
		</Conversation>
	);
}

export const ShortTranscript: Story = {
	render: () => <Transcript count={2} />,
};

export const PinnedToBottom: Story = {
	render: () => <Transcript count={TURNS.length} />,
};

export const ScrolledUp: Story = {
	render: () => <Transcript count={TURNS.length} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const scroller = canvas.getByRole("log").firstElementChild;
		if (!(scroller instanceof HTMLElement)) {
			throw new Error("The conversation has no scroll element");
		}
		await waitFor(() => expect(scroller.scrollTop).toBeGreaterThan(0));
		scroller.scrollTop = 0;
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: "Scroll to bottom" }),
			).toBeVisible(),
		);
	},
};

export const Empty: Story = {
	render: () => (
		<Conversation>
			<ConversationEmptyState />
		</Conversation>
	),
};

export const EmptyCustom: Story = {
	render: () => (
		<Conversation>
			<ConversationEmptyState
				description="Ask the agent to fix a bug, write a test or explain a file."
				icon={<MessagesSquareIcon className="size-6" />}
				title="Start a chat in fix/tab-drag"
			/>
		</Conversation>
	),
};

export const Loading: Story = {
	render: () => (
		<Conversation>
			<ConversationLoadingState />
		</Conversation>
	),
};

export const LoadingCustomLabel: Story = {
	render: () => (
		<Conversation>
			<ConversationLoadingState label="Restoring 248 messages from the session…" />
		</Conversation>
	),
};
