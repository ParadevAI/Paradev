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
		await expect(
			canvas.getByText("Message Juniper about this task"),
		).toBeVisible();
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

export const NoThreadYet: Story = {
	args: { state: withoutThread },
	beforeEach: () => {
		taskActions.comment.mockImplementation(
			() => new Promise((resolve) => setTimeout(() => resolve(null), 50)),
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("You created the task");
		const box = () => canvas.getByRole("textbox", { name: "Prompt" });
		await userEvent.click(box());
		await userEvent.keyboard("Any news?{Enter}");
		await waitFor(() =>
			expect(taskActions.comment).toHaveBeenCalledWith(TASK_ID, "Any news?"),
		);
		await waitFor(() => expect(box()).toHaveTextContent("Any news?"));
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
		threadSync.findOfTask.mockRejectedValue(new Error("offline"));
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByRole("alert")).toHaveTextContent(
			"Couldn't load the conversation.",
		);
		threadSync.findOfTask.mockResolvedValue(null);
		await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
		await expect(await canvas.findByText("You created the task")).toBeVisible();
	},
};
