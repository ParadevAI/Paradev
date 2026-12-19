import type { Meta, StoryObj } from "@storybook/react-vite";
import { ListTodoIcon, MessageSquareIcon, Trash2Icon } from "lucide-react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	Queue,
	QueueItem,
	QueueItemAction,
	QueueItemActions,
	QueueItemAttachment,
	QueueItemContent,
	QueueItemDescription,
	QueueItemFile,
	QueueItemImage,
	QueueItemIndicator,
	QueueList,
	QueueSection,
	QueueSectionContent,
	QueueSectionLabel,
	QueueSectionTrigger,
	type QueueTodo,
} from "./queue";

const SCREENSHOT =
	"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32'%3E%3Crect width='32' height='32' fill='%231f2937'/%3E%3Crect x='4' y='6' width='24' height='4' rx='1' fill='%2360a5fa'/%3E%3Crect x='4' y='14' width='16' height='3' rx='1' fill='%239ca3af'/%3E%3Crect x='4' y='21' width='20' height='3' rx='1' fill='%239ca3af'/%3E%3C/svg%3E";

const todos: QueueTodo[] = [
	{
		id: "todo-1",
		title: "Read the existing retry logic in sync-client.ts",
		status: "completed",
	},
	{
		id: "todo-2",
		title: "Add exponential backoff with jitter",
		description: "Cap at 30 s, pass the random source in so tests stay fixed",
		status: "completed",
	},
	{
		id: "todo-3",
		title: "Cover the 429 and 503 paths in sync-client.test.ts",
		status: "pending",
	},
	{
		id: "todo-4",
		title: "Run bun test and bun run typecheck",
		status: "pending",
	},
];

const manyTodos: QueueTodo[] = [
	"Audit every caller of parseWorktreeList",
	"Move the parser to packages/shared",
	"Update host-service imports",
	"Update desktop renderer imports",
	"Delete the duplicate in apps/cli",
	"Add a test for detached HEAD entries",
	"Add a test for bare repositories",
	"Add a test for locked worktrees",
	"Run the host-service native suite",
	"Run lint and typecheck",
	"Write the PR description",
	"Reply to the review comments",
].map((title, index) => ({
	id: `todo-${index}`,
	title,
	status: index < 5 ? "completed" : "pending",
}));

function TodoItems({ items }: { items: QueueTodo[] }) {
	return (
		<QueueList>
			{items.map((todo) => {
				const completed = todo.status === "completed";
				return (
					<QueueItem key={todo.id}>
						<div className="flex items-center gap-2">
							<QueueItemIndicator completed={completed} />
							<QueueItemContent completed={completed}>
								{todo.title}
							</QueueItemContent>
						</div>
						{todo.description && (
							<QueueItemDescription completed={completed}>
								{todo.description}
							</QueueItemDescription>
						)}
					</QueueItem>
				);
			})}
		</QueueList>
	);
}

function QueuedMessages({ onRemove }: { onRemove: () => void }) {
	return (
		<QueueList>
			<QueueItem>
				<div className="flex items-center gap-2">
					<QueueItemIndicator />
					<QueueItemContent>
						Also make the sidebar badge match this screenshot
					</QueueItemContent>
					<QueueItemActions>
						<QueueItemAction
							aria-label="Remove queued message"
							onClick={onRemove}
						>
							<Trash2Icon size={12} />
						</QueueItemAction>
					</QueueItemActions>
				</div>
				<QueueItemAttachment>
					<QueueItemImage src={SCREENSHOT} alt="Sidebar badge screenshot" />
					<QueueItemFile>sidebar-badge-spec.pdf</QueueItemFile>
				</QueueItemAttachment>
			</QueueItem>
			<QueueItem>
				<div className="flex items-center gap-2">
					<QueueItemIndicator />
					<QueueItemContent>
						When you are done, open a PR against main and paste the link here so
						I can review it before standup
					</QueueItemContent>
					<QueueItemActions>
						<QueueItemAction
							aria-label="Remove queued message"
							onClick={onRemove}
						>
							<Trash2Icon size={12} />
						</QueueItemAction>
					</QueueItemActions>
				</div>
			</QueueItem>
		</QueueList>
	);
}

const removeQueued = fn();

const meta = {
	title: "AI Elements/Queue",
	component: Queue,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Queue>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Todos: Story = {
	render: () => (
		<Queue>
			<QueueSection defaultOpen>
				<QueueSectionTrigger>
					<QueueSectionLabel
						count={todos.length}
						icon={<ListTodoIcon className="size-4" />}
						label="Todos"
					/>
				</QueueSectionTrigger>
				<QueueSectionContent>
					<TodoItems items={todos} />
				</QueueSectionContent>
			</QueueSection>
		</Queue>
	),
};

export const QueuedMessagesWithAttachments: Story = {
	render: () => (
		<Queue>
			<QueueSection defaultOpen>
				<QueueSectionTrigger>
					<QueueSectionLabel
						count={2}
						icon={<MessageSquareIcon className="size-4" />}
						label="Queued"
					/>
				</QueueSectionTrigger>
				<QueueSectionContent>
					<QueuedMessages onRemove={removeQueued} />
				</QueueSectionContent>
			</QueueSection>
		</Queue>
	),
};

export const ActionShownOnKeyboardFocus: Story = {
	render: QueuedMessagesWithAttachments.render,
	play: async ({ canvasElement }) => {
		const remove = within(canvasElement).getAllByRole("button", {
			name: "Remove queued message",
		})[0] as HTMLElement;
		for (let i = 0; i < 20 && document.activeElement !== remove; i++) {
			await userEvent.tab();
		}
		await expect(remove).toHaveFocus();
		await waitFor(() => expect(getComputedStyle(remove).opacity).toBe("1"));
	},
};

export const Collapsed: Story = {
	render: () => (
		<Queue>
			<QueueSection>
				<QueueSectionTrigger>
					<QueueSectionLabel
						count={todos.length}
						icon={<ListTodoIcon className="size-4" />}
						label="Todos"
					/>
				</QueueSectionTrigger>
				<QueueSectionContent>
					<TodoItems items={todos} />
				</QueueSectionContent>
			</QueueSection>
		</Queue>
	),
};

export const LongListScrolls: Story = {
	render: () => (
		<Queue>
			<QueueSection defaultOpen>
				<QueueSectionTrigger>
					<QueueSectionLabel
						count={manyTodos.length}
						icon={<ListTodoIcon className="size-4" />}
						label="Todos"
					/>
				</QueueSectionTrigger>
				<QueueSectionContent>
					<TodoItems items={manyTodos} />
				</QueueSectionContent>
			</QueueSection>
		</Queue>
	),
};

export const TwoSections: Story = {
	render: () => (
		<Queue>
			<QueueSection defaultOpen>
				<QueueSectionTrigger>
					<QueueSectionLabel
						count={2}
						icon={<MessageSquareIcon className="size-4" />}
						label="Queued"
					/>
				</QueueSectionTrigger>
				<QueueSectionContent>
					<QueuedMessages onRemove={removeQueued} />
				</QueueSectionContent>
			</QueueSection>
			<QueueSection>
				<QueueSectionTrigger>
					<QueueSectionLabel
						count={todos.length}
						icon={<ListTodoIcon className="size-4" />}
						label="Todos"
					/>
				</QueueSectionTrigger>
				<QueueSectionContent>
					<TodoItems items={todos} />
				</QueueSectionContent>
			</QueueSection>
		</Queue>
	),
};
