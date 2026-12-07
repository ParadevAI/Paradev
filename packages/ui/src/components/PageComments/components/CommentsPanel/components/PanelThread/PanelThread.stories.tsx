import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	type CommentsScene,
	PRIYA,
	SERVED_VERSION,
	THEO,
	THREAD_HEADLINE,
	THREAD_IMAGES,
	THREAD_LONG,
	THREAD_OLD_VERSION,
	THREAD_POSTING,
	THREAD_REMOVAL,
	THREAD_REPLIES,
	THREAD_RESOLVED,
	withComments,
} from "../../../../fixtures";
import { PanelThread } from "./PanelThread";

const meta = {
	title: "Page comments/Thread",
	component: PanelThread,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background p-6">
				<div className="w-[324px]">
					<Story />
				</div>
			</div>
		),
		withComments,
	],
	args: {
		thread: THREAD_HEADLINE,
		active: false,
		servedVersion: SERVED_VERSION,
		onSelect: fn(),
		onReply: fn(),
		onEdit: fn(),
		onToggleResolved: fn(),
		onDelete: fn(),
	},
} satisfies Meta<typeof PanelThread>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One comment on a quoted part of the page. Hover the comment for its actions. */
export const Open: Story = {};

/** The thread whose pin is selected on the page. */
export const Active: Story = { args: { active: true } };

/** More than three comments fold to the first and the last two; one is from an agent. */
export const FoldedReplies: Story = { args: { thread: THREAD_REPLIES } };

export const AllReplies: Story = {
	args: { thread: THREAD_REPLIES },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Show 2 replies" }),
		);
		await expect(
			await canvas.findByText(/I re-ran the query with creators only/),
		).toBeVisible();
	},
};

export const LongBody: Story = { args: { thread: THREAD_LONG } };

export const WithImages: Story = { args: { thread: THREAD_IMAGES } };

/** Resolved, and written against an earlier version of the page. */
export const Resolved: Story = { args: { thread: THREAD_RESOLVED } };

export const FromEarlierVersion: Story = {
	args: { thread: THREAD_OLD_VERSION },
};

/** Not saved yet: no actions and no reply box until the server has the thread. */
export const Posting: Story = { args: { thread: THREAD_POSTING } };

export const Editing: Story = {
	args: { thread: THREAD_REMOVAL },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Edit comment" }));
		const editor = await canvas.findByRole("textbox", { name: "Edit comment" });
		await expect(editor).toHaveValue("Delete this");
		await expect(editor).toBeVisible();
	},
};

/** A reader who wrote none of it and does not own the page can resolve, not edit or delete. */
export const SomeoneElsesThread: Story = {
	parameters: {
		comments: { user: THEO, pageOwnerId: PRIYA.id } satisfies CommentsScene,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Resolve thread" }),
		).toBeInTheDocument();
		await expect(
			canvas.queryByRole("button", { name: "Delete thread" }),
		).toBeNull();
		await expect(
			canvas.queryByRole("button", { name: "Edit comment" }),
		).toBeNull();
	},
};
