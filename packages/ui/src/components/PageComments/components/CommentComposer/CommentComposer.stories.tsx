import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	COMPOSED_IMAGES,
	type CommentsScene,
	never,
	withComments,
} from "../../fixtures";
import { CommentComposer } from "./CommentComposer";

const PNG_PIXEL =
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const capture = () =>
	new File(
		[Uint8Array.from(atob(PNG_PIXEL), (char) => char.charCodeAt(0))],
		"step-two-iphone-se.png",
		{ type: "image/png" },
	);

const meta = {
	title: "Page comments/Composer",
	component: CommentComposer,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background p-6">
				<div className="w-[350px] rounded-lg border bg-popover text-popover-foreground shadow-lg">
					<Story />
				</div>
			</div>
		),
		withComments,
	],
	args: { isReply: false, onSubmit: fn() },
} satisfies Meta<typeof CommentComposer>;

export default meta;
type Story = StoryObj<typeof meta>;

const attach = async (canvasElement: HTMLElement) => {
	const input =
		canvasElement.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw new Error("The composer has no file input");
	await userEvent.upload(input, capture());
};

/** Empty: nothing to send yet. */
export const NewComment: Story = {};

export const Reply: Story = { args: { isReply: true } };

export const Typed: Story = {
	args: {
		initialValue:
			"Can the chart use the same week boundaries as the table above it?",
	},
};

export const WithImages: Story = {
	args: {
		initialValue: "Two captures from this morning.",
		initialAttachments: COMPOSED_IMAGES.slice(0, 2),
	},
};

/** Four images is the limit, so the attach button is off. An image alone can be sent. */
export const ImageLimit: Story = {
	args: { initialAttachments: COMPOSED_IMAGES },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Attach image" }),
		).toBeDisabled();
		await expect(
			canvas.getByRole("button", { name: "Post comment" }),
		).toBeEnabled();
	},
};

/** An image is still uploading: send waits for it. */
export const Uploading: Story = {
	parameters: {
		comments: { store: { uploadImage: never } } satisfies CommentsScene,
	},
	args: { initialValue: "The step-two screen clips on small phones." },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await attach(canvasElement);
		await expect(
			await canvas.findByAltText("step-two-iphone-se.png"),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Post comment" }),
		).toBeDisabled();
	},
};

export const UploadFailed: Story = {
	parameters: {
		comments: {
			store: {
				uploadImage: async () => {
					throw new Error("The upload was refused");
				},
			},
		} satisfies CommentsScene,
	},
	play: async ({ canvasElement }) => {
		await attach(canvasElement);
		await expect(
			await within(canvasElement).findByTitle(
				"Couldn't upload step-two-iphone-se.png",
			),
		).toBeVisible();
	},
};

/** The post did not land, so the text comes back to be sent again. */
export const SendFailed: Story = {
	args: {
		isReply: true,
		onSubmit: fn(async () => {
			throw new Error("The reply was not saved");
		}),
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const box = canvas.getByPlaceholderText("Reply to thread…");
		await userEvent.type(box, "Fixed in version 5.");
		await userEvent.click(canvas.getByRole("button", { name: "Send reply" }));
		await expect(args.onSubmit).toHaveBeenCalledWith("Fixed in version 5.", []);
		await waitFor(() => expect(box).toHaveValue("Fixed in version 5."));
	},
};
