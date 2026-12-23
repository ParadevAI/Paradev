import type { Meta, StoryObj } from "@storybook/react-vite";
import { EMPTY_LIVE } from "@superset/chats-sync";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, within } from "storybook/test";
import type { MessageActions } from "../MessageItem";
import { ChatThread } from "./ChatThread";
import { NOW, STATE } from "./fixtures";

const actions: MessageActions = {
	reply: fn(),
	edit: fn(),
	copy: fn(),
	remove: fn(),
	retry: fn(),
	discard: fn(),
	jumpTo: fn(),
	answerQuestion: fn(),
	answerForm: fn(),
	details: fn(),
	openTask: fn(),
	toggleTask: fn(),
	openTriggers: fn(),
	fileLink: fn(async () => ""),
	openFile: fn(),
};

const meta = {
	component: ChatThread,
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<StoryRouter>
				<div className="flex h-[560px] w-[820px] flex-col bg-background">
					<Story />
				</div>
			</StoryRouter>
		),
	],
	args: {
		state: STATE,
		chatId: "g-me",
		isGroup: false,
		now: NOW,
		highlightedId: null,
		actions,
		onLoadOlder: fn(),
		intro: null,
		working: [],
		live: EMPTY_LIVE,
		failures: [],
		showsWork: () => true,
	},
} satisfies Meta<typeof ChatThread>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EventsWithOneDev: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", { name: "2 events · 1 handled" }),
		).toBeVisible();
		await expect(canvas.queryByText(/added a trigger/)).toBeNull();
	},
};

export const EventsInAGroup: Story = {
	args: { chatId: "g-trip", isGroup: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", {
				name: "Trip added a trigger: Watch #support · New message in #support",
			}),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Trip · 2 events · 1 handled" }),
		).toBeVisible();
	},
};
