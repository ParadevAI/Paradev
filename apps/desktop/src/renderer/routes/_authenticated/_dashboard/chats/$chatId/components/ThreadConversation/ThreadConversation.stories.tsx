import type { Meta, StoryObj } from "@storybook/react-vite";
import { EMPTY_LIVE, EMPTY_STREAM } from "@superset/chats-sync";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryLocalHostService } from "renderer/lib/storybook/StoryLocalHostService";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	ASKS,
	chatOf,
	chats,
	GROUP_PERSONS,
	GROUP_TRIGGERS,
	LISTED,
	LOADED,
	NEW,
	NOW,
	PERSONS,
	RUNS,
	talk,
	threadSync,
} from "./fixtures";
import { ThreadConversation } from "./ThreadConversation";

const meta = {
	component: ThreadConversation,
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<StoryLocalHostService>
				<StoryRouter>
					<div className="flex h-[640px] w-[820px] flex-col bg-background">
						<Story />
					</div>
				</StoryRouter>
			</StoryLocalHostService>
		),
	],
	args: {
		state: LOADED,
		chat: chatOf("g-me"),
		threadId: ASKS,
		chats,
		now: NOW,
		open: { details: fn(), openTask: fn(), openTrigger: fn() },
	},
} satisfies Meta<typeof ThreadConversation>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AsksThePerson: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("link", { name: "Open in Slack" }),
		).toHaveAttribute("href", `https://example.com/${ASKS}`);
		await userEvent.click(
			canvas.getByRole("button", { name: "File as urgent" }),
		);
		await expect(talk.dispatch).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "answer-question",
				answer: "File as urgent",
			}),
		);
	},
};

export const StartedByThePerson: Story = {
	args: { threadId: PERSONS },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("You started this thread"),
		).toBeVisible();
		await expect(
			canvas.getByText("Message Juniper in this thread"),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("textbox", { name: "Prompt" }));
		await userEvent.keyboard("Shorter, please{Enter}");
		await waitFor(() =>
			expect(talk.dispatch).toHaveBeenCalledWith(
				expect.objectContaining({ type: "send", text: "Shorter, please" }),
			),
		);
	},
};

export const Running: Story = {
	args: {
		threadId: RUNS,
		state: {
			...LOADED,
			threadMessages: {
				...LOADED.threadMessages,
				[RUNS]: { messages: [], older: { hasMore: false, loading: false } },
			},
		},
		chats: {
			...chats,
			turns: {
				...EMPTY_LIVE,
				threads: {
					[RUNS]: {
						...EMPTY_LIVE,
						active: [
							{
								devId: "m-me",
								groupId: "g-me",
								turnId: "turn-1",
								parentTurnId: null,
								phase: "running",
								stream: EMPTY_STREAM,
								since: NOW.getTime(),
							},
						],
					},
				},
			},
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("group", {
				name: "Juniper is working",
			}),
		).toBeVisible();
	},
};

export const Loading: Story = {
	args: { state: LISTED },
	beforeEach: () => {
		threadSync.open.mockReturnValue(new Promise(() => {}));
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("status", {
				name: "Loading the conversation",
			}),
		).toBeVisible();
		await expect(threadSync.open).toHaveBeenCalledWith(ASKS);
	},
};

export const CouldNotLoad: Story = {
	args: { state: LISTED },
	beforeEach: () => {
		threadSync.open.mockRejectedValue(new Error("offline"));
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const again = await canvas.findByRole("button", { name: "Try again" });
		const asked = threadSync.open.mock.calls.length;
		await userEvent.click(again);
		await waitFor(() =>
			expect(threadSync.open.mock.calls.length).toBeGreaterThan(asked),
		);
		await expect(await canvas.findByRole("alert")).toHaveTextContent(
			"Couldn't load the thread.",
		);
	},
};

export const NewWithADev: Story = {
	args: { threadId: NEW, state: LISTED },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const heading = await canvas.findByRole("heading", {
			name: "New thread with Juniper",
		});
		await expect(heading.getBoundingClientRect().top).toBeGreaterThan(
			canvasElement.getBoundingClientRect().top + 150,
		);
		await expect(canvas.getByText("What should Juniper do?")).toBeVisible();
		await expect(canvas.getByRole("textbox", { name: "Prompt" })).toHaveFocus();
	},
};

export const NewInAGroup: Story = {
	args: { threadId: NEW, state: LISTED, chat: chatOf("g-trip") },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("heading", { name: "New thread in Trip" }),
		).toBeVisible();
		await expect(
			canvas.getByText("Message this thread, or ask @Trip"),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("textbox", { name: "Prompt" }));
		await userEvent.keyboard("@Tri");
		await waitFor(() =>
			expect(
				within(document.body).getByRole("option", { name: /Trip/ }),
			).toBeVisible(),
		);
		await userEvent.keyboard("{Escape}{Control>}a{/Control}{Backspace}");
	},
};

export const PeopleAndADevInAGroup: Story = {
	args: { threadId: GROUP_PERSONS, chat: chatOf("g-trip") },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Priya started this thread"),
		).toBeVisible();
		await expect(canvas.getAllByText("Priya")).toHaveLength(2);
		await expect(canvas.getByText("Trip")).toBeVisible();
		await expect(
			canvas.getByText("Message this thread, or ask @Trip"),
		).toBeVisible();
	},
};

export const TriggersThreadInAGroup: Story = {
	args: { threadId: GROUP_TRIGGERS, chat: chatOf("g-trip") },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Message Trip in this thread"),
		).toBeVisible();
	},
};
