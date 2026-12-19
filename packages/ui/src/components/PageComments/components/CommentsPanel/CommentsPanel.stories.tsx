import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	allPinned,
	type CommentsScene,
	never,
	PAGE_THREADS,
	PAGE_TITLE,
	pinnedOnServedVersion,
	SERVED_VERSION,
	THREAD_HEADLINE,
	THREAD_OLD_VERSION,
	withComments,
} from "../../fixtures";
import { CommentsPanel } from "./CommentsPanel";

const scene = (overrides: CommentsScene = {}): { comments: CommentsScene } => ({
	comments: {
		threads: PAGE_THREADS,
		panelOpen: true,
		rects: allPinned(PAGE_THREADS),
		...overrides,
	},
});

const meta = {
	title: "Page comments/Comments panel",
	component: CommentsPanel,
	decorators: [
		(Story) => (
			<div className="relative h-screen bg-muted/40">
				<Story />
			</div>
		),
		withComments,
	],
	args: { servedVersion: SERVED_VERSION },
	parameters: scene(),
} satisfies Meta<typeof CommentsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Open threads, newest activity first, grouped by day. */
export const Threads: Story = {};

export const ResolvedShown: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Show resolved (1)" }),
		);
		await expect(await canvas.findByText("Fixed in version 4.")).toBeVisible();
	},
};

/** The page no longer has what one thread was written against, so it is listed apart. */
export const NotOnThisVersion: Story = {
	parameters: scene({
		threads: [THREAD_HEADLINE, THREAD_OLD_VERSION],
		rects: pinnedOnServedVersion([THREAD_HEADLINE, THREAD_OLD_VERSION]),
	}),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Not on this version"),
		).toBeVisible();
	},
};

export const SelectedThread: Story = {
	parameters: scene({ activeThreadId: THREAD_HEADLINE.id }),
};

export const Empty: Story = { parameters: scene({ threads: [], rects: [] }) };

export const Loading: Story = {
	parameters: scene({ threads: [], rects: undefined, isLoading: true }),
};

/** On a narrow viewport the panel is a full sheet and carries the page's header. */
export const WithHeader: Story = {
	args: {
		header: <p className="truncate font-medium text-sm">{PAGE_TITLE}</p>,
	},
};

/** A delete that has not answered yet: the thread's actions wait. */
export const Deleting: Story = {
	parameters: scene({
		threads: [THREAD_HEADLINE],
		rects: allPinned([THREAD_HEADLINE]),
		store: { deleteThread: never },
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: "Delete thread" }),
		);
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: "Delete thread" }),
			).toBeDisabled(),
		);
	},
};
