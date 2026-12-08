import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	expectInside,
	expectNoPageScroll,
	NARROW_PANE,
	paneOf,
	storyPane,
} from "../../../../utils/storyLayout";
import type { PromptInputAttachment } from "../../types";
import { AttachmentPills } from "./AttachmentPills";

const SCREENSHOT = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="100%" height="100%" fill="#1e293b"/><rect x="20" y="20" width="180" height="16" fill="#94a3b8"/></svg>',
)}`;
const BROKEN = "data:image/png;base64,bm90LWFuLWltYWdl";
const LONG_NAME = `relay-reconnect-${"backoff-with-jitter-".repeat(6)}trace.log`;

const file = (name: string, type: string) => new File(["x"], name, { type });

const image: PromptInputAttachment = {
	id: "a1",
	file: file("screenshot.png", "image/png"),
	previewUrl: SCREENSHOT,
	sourcePath: "/Users/dev/Desktop/screenshot.png",
};
const log: PromptInputAttachment = {
	id: "a2",
	file: file("relay.log", "text/plain"),
	sourcePath: "/Users/dev/logs/relay.log",
};
const pdf: PromptInputAttachment = {
	id: "a3",
	file: file("spec.pdf", "application/pdf"),
};
const pasted: PromptInputAttachment = {
	id: "a4",
	file: file("pasted.txt", "text/plain"),
	pastedText:
		"Error: relay closed the socket (code 1006)\n    at scheduleReconnect (reconnect.ts:12)\n    at onClose (socket.ts:88)",
};
const unnamed: PromptInputAttachment = { id: "a5", file: file("", "") };

const meta = {
	title: "Chat/AttachmentPills",
	component: AttachmentPills,
	decorators: [paneOf(560)],
	args: {
		attachments: [image, log, pdf, pasted],
		onRemove: fn(),
		onRemoveQuote: fn(),
		onPreviewError: fn(),
		onReveal: fn(),
		onAttachmentClick: fn(),
	},
} satisfies Meta<typeof AttachmentPills>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Mixed: Story = {};

/** Nothing renders with no attachments and no quotes. */
export const Empty: Story = { args: { attachments: [] } };

export const QuotesOnly: Story = {
	args: {
		attachments: [],
		quotes: ["The reconnect timer resets its delay on every close event."],
	},
};

export const Uploading: Story = {
	args: { uploading: new Set([image.file, pasted.file]) },
};

export const UnnamedFile: Story = {
	args: { attachments: [unnamed] },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("attachment")).toBeVisible();
	},
};

export const BrokenPreview: Story = {
	args: { attachments: [{ ...image, previewUrl: BROKEN }] },
	play: async ({ args }) => {
		await waitFor(() => expect(args.onPreviewError).toHaveBeenCalledWith("a1"));
	},
};

export const RemoveByKeyboard: Story = {
	args: { attachments: [log] },
	play: async ({ args, canvasElement }) => {
		const remove = within(canvasElement).getByRole("button", {
			name: "Remove attachment",
		});
		remove.focus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onRemove).toHaveBeenCalledWith("a2");
	},
};

export const ManyNarrow: Story = {
	decorators: [paneOf(NARROW_PANE)],
	args: {
		attachments: [
			image,
			{ ...log, id: "b1", file: file(LONG_NAME, "text/plain") },
			pdf,
			pasted,
			...Array.from({ length: 6 }, (_, index) => ({
				id: `m${index}`,
				file: file(`notes-${index + 1}.md`, "text/markdown"),
			})),
		],
		quotes: [
			`${"The reconnect timer resets its delay on every close event. ".repeat(4)}`,
		],
	},
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		await expectInside(pane, within(pane).getAllByRole("button"));
		await expectNoPageScroll(canvasElement);
	},
};
