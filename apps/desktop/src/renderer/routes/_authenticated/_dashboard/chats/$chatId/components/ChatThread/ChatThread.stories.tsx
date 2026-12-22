import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import type { MessageActions } from "../MessageItem";
import { ChatThread } from "./ChatThread";
import { CHAT_ID, LOADED, NOW, withLoad } from "./fixtures";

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
	turnIntoTask: fn(),
	openTask: fn(),
	toggleTask: fn(),
	fileLink: fn(async () => ""),
	openFile: fn(),
};

const INTRO = "This is the start of your chat with Juniper.";

const meta = {
	component: ChatThread,
	decorators: [
		(Story) => (
			<div className="flex h-[480px] w-[720px] flex-col bg-background">
				<Story />
			</div>
		),
	],
	args: {
		state: LOADED,
		chatId: CHAT_ID,
		isGroup: false,
		now: NOW,
		highlightedId: null,
		actions,
		onLoadOlder: fn(),
		onRetryLoad: fn(),
		intro: (
			<p className="pt-12 text-center text-muted-foreground text-sm">{INTRO}</p>
		),
		working: [],
		live: { active: [], finished: [], quiet: [] },
	},
} satisfies Meta<typeof ChatThread>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {};

export const LoadingMessages: Story = {
	args: { state: withLoad("last", "loading") },
	play: async ({ canvasElement, args }) => {
		await expect(within(canvasElement).queryByText(INTRO)).toBeNull();
		await expect(args.onLoadOlder).not.toHaveBeenCalled();
	},
};

export const LoadFailed: Story = {
	args: { state: withLoad("last", "failed") },
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Retry" }),
		);
		await expect(args.onRetryLoad).toHaveBeenCalledOnce();
	},
};

export const CatchingUpFailed: Story = {
	args: { state: withLoad("stale", "failed") },
};
