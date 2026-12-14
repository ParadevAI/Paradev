import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	COMPOSED_IMAGES,
	THREAD_HEADLINE,
	THREAD_REPLIES,
	withComments,
} from "../../../../fixtures";
import { CommentPopover } from "./CommentPopover";

/** The card as it hangs off a pin at `point`, inside a page area of the `container` size. */
const meta = {
	title: "Page comments/Popover",
	component: CommentPopover,
	decorators: [
		(Story, { args }) => (
			<div className="min-h-screen bg-background p-6">
				<div
					className="relative rounded-md bg-white"
					style={{
						width: args.container.width,
						height: args.container.height,
					}}
				>
					<span
						className="absolute size-2 rounded-full bg-blue-600"
						style={{ left: args.point.x - 4, top: args.point.y - 4 }}
					/>
					<Story />
				</div>
			</div>
		),
		withComments,
	],
	args: {
		point: { x: 120, y: 60 },
		container: { width: 760, height: 560 },
		thread: null,
		onSubmit: fn(),
		onDismiss: fn(),
	},
} satisfies Meta<typeof CommentPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A new comment: the quick actions sit above the composer. */
export const NewComment: Story = { args: { onQuick: fn() } };

export const QuickFeedbackMenu: Story = {
	args: { onQuick: fn() },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Quick feedback" }),
		);
		await expect(await canvas.findByText("Clarify this")).toBeVisible();
	},
};

/** A post that failed comes back as the draft it was, text and images. */
export const RestoredDraft: Story = {
	args: {
		onQuick: fn(),
		initialValue: "The step-two screen clips on small phones.",
		initialAttachments: COMPOSED_IMAGES.slice(0, 1),
	},
};

export const Thread: Story = {
	args: {
		thread: THREAD_HEADLINE,
		onEdit: fn(),
		onToggleResolved: fn(),
		onDelete: fn(),
	},
};

/** A long thread scrolls inside the card. */
export const LongThread: Story = {
	args: { ...Thread.args, thread: THREAD_REPLIES },
};

/** No room below the pin, so the card opens above it. */
export const NearTheBottom: Story = {
	args: { ...Thread.args, point: { x: 120, y: 520 } },
};

/** A narrow pane: the card shrinks to the room there is and stays inside the edge. */
export const NarrowContainer: Story = {
	args: {
		onQuick: fn(),
		point: { x: 220, y: 60 },
		container: { width: 300, height: 560 },
	},
};
