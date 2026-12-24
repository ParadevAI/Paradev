import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { StoryLocalHostService } from "renderer/lib/storybook/StoryLocalHostService";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	chatOf,
	chats,
	LISTED,
	LOADED,
	NOW,
	TASK_ACTIVITY,
	TASK_ID,
	TASK_THREAD,
	talk,
	taskActions,
	threadSync,
} from "../ThreadConversation/fixtures";
import { TaskThreadPanel } from "./TaskThreadPanel";

const task = LISTED.tasks.find(({ id }) => id === TASK_ID);
if (!task) throw new Error("The fixture has no task");

const withoutThread = {
	...LISTED,
	threads: LISTED.threads?.filter(({ id }) => id !== TASK_THREAD),
};

const personsTask = {
	...task,
	chatId: "g-trip",
	assigneeId: "u1",
	assigneeDevId: null,
};

const meta = {
	component: TaskThreadPanel,
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<StoryCloudTrpcProvider
				answers={{ "taskRecord.labels": () => [], "taskLabel.list": () => [] }}
			>
				<StoryLocalHostService>
					<StoryRouter>
						<div className="h-[720px] w-[440px] bg-background">
							<Story />
						</div>
					</StoryRouter>
				</StoryLocalHostService>
			</StoryCloudTrpcProvider>
		),
	],
	args: {
		state: LOADED,
		chat: chatOf("g-me"),
		task,
		chats,
		now: NOW,
		open: { details: fn(), openTask: fn(), openTrigger: fn() },
		onExpand: fn(),
		onBack: fn(),
		onClose: fn(),
	},
} satisfies Meta<typeof TaskThreadPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ActivityAndMessages: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const list = await waitFor(() => {
			const comment = canvas.getByText(
				"Keep the return URL when SSO is on too.",
			);
			return [
				canvas.getByText("You created the task"),
				canvas.getByText(/^Found it/),
				comment,
				canvas.getByText("Does this change the mobile app?"),
			];
		});
		for (const [index, entry] of list.slice(1).entries())
			await expect(list[index]?.compareDocumentPosition(entry)).toBe(
				Node.DOCUMENT_POSITION_FOLLOWING,
			);
		await expect(
			canvas.getByRole("textbox", { name: "Prompt" }),
		).not.toHaveFocus();
		const placeholder = canvas.getByText("Message Juniper about this task");
		await expect(placeholder).toBeVisible();
		await expect(placeholder).toHaveStyle({
			whiteSpace: "nowrap",
			textOverflow: "ellipsis",
		});
		await userEvent.click(
			canvas.getByRole("button", { name: "Open in a tab" }),
		);
		await expect(args.onExpand).toHaveBeenCalledOnce();
	},
};

export const SendsToTheThread: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("textbox", { name: "Prompt" }),
		);
		await userEvent.keyboard("Add a test{Enter}");
		await waitFor(() =>
			expect(talk.dispatch).toHaveBeenCalledWith(
				expect.objectContaining({ type: "send", text: "Add a test" }),
			),
		);
		await expect(taskActions.comment).not.toHaveBeenCalled();
	},
};

export const MakesTheThread: Story = {
	args: { state: withoutThread },
	beforeEach: () => {
		threadSync.openOfTask.mockReturnValue(new Promise(() => {}));
		talk.dispatch.mockClear();
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(threadSync.openOfTask).toHaveBeenCalledWith({
				id: TASK_ID,
				chatId: "g-me",
			}),
		);
		const box = canvas.getByRole("textbox", { name: "Prompt" });
		await userEvent.click(box);
		await userEvent.keyboard("Any news?{Enter}");
		await expect(talk.dispatch).not.toHaveBeenCalled();
		await expect(box).toHaveTextContent("Any news?");
		await userEvent.keyboard("{Control>}a{/Control}{Backspace}");
		await expect(box).not.toHaveTextContent("Any news?");
	},
};

export const FailedTurn: Story = {
	beforeEach: () => {
		taskActions.activity.mockResolvedValue([
			...TASK_ACTIVITY,
			{
				id: "a4",
				taskId: TASK_ID,
				kind: "failed",
				text: "The computer went offline",
				actor: { kind: "dev", id: "m-me" },
				at: "2026-10-10T11:40:00.000Z",
			},
		]);
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(/The computer went offline/),
		).toBeVisible();
	},
};

export const PersonsTaskInAGroup: Story = {
	args: {
		chat: chatOf("g-trip"),
		state: { ...LOADED, tasks: [personsTask] },
		task: personsTask,
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(
				/^Write about this task, or ask @/,
			),
		).toBeVisible();
	},
};

export const Loading: Story = {
	args: { state: LISTED },
	beforeEach: () => {
		threadSync.open.mockReturnValue(new Promise(() => {}));
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("status", { name: "Loading the conversation" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("textbox", { name: "Task title" }),
		).toBeVisible();
	},
};

export const CouldNotLoad: Story = {
	args: { state: withoutThread },
	beforeEach: () => {
		threadSync.openOfTask.mockRejectedValue(new Error("offline"));
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByRole("alert")).toHaveTextContent(
			"Couldn't load the conversation.",
		);
		threadSync.openOfTask.mockClear();
		await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
		await waitFor(() => expect(threadSync.openOfTask).toHaveBeenCalledOnce());
	},
};
