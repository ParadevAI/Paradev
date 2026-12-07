import type { Meta, StoryObj } from "@storybook/react-vite";
import { useCallback, useRef, useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { NARROW_PANE_PX, WIDE_PANE_PX } from "../../utils/messageRowStories";
import { ReplySelectionToolbar } from "./ReplySelectionToolbar";

const REPLY =
	"The address form validates the postcode twice: once on blur and once on submit. The second check runs against the old value, so a corrected postcode still shows the error until the user types again.";

/** A reply in a pane, with the toolbar over its first or last words. */
function SelectedReply({
	anchorAt,
	onAddToChat,
	onCopied,
	width,
}: {
	anchorAt: "start" | "end";
	onAddToChat: () => void;
	onCopied: () => void;
	width: number;
}) {
	const toolbarRef = useRef<HTMLDivElement>(null);
	const [target, setTarget] = useState<{
		boundary: HTMLElement;
		anchor: HTMLElement;
	} | null>(null);
	const boundaryRef = useCallback((boundary: HTMLDivElement | null) => {
		const anchor = boundary?.querySelector<HTMLElement>("[data-anchor]");
		if (boundary && anchor) setTarget({ boundary, anchor });
	}, []);
	return (
		<div
			className="mt-16 rounded border border-border p-3 text-sm"
			data-story-pane=""
			ref={boundaryRef}
			style={{ width }}
		>
			{anchorAt === "start" && <mark data-anchor="">The address form</mark>}
			{anchorAt === "start" ? REPLY.slice("The address form".length) : REPLY}
			{anchorAt === "end" && <mark data-anchor=""> again.</mark>}
			{target && (
				<ReplySelectionToolbar
					anchor={{
						getBoundingClientRect: () => target.anchor.getBoundingClientRect(),
						contextElement: target.anchor,
					}}
					boundary={target.boundary}
					onAddToChat={onAddToChat}
					onCopied={onCopied}
					ref={toolbarRef}
					text="The second check runs against the old value"
				/>
			)}
		</div>
	);
}

const meta = {
	component: SelectedReply,
	args: {
		anchorAt: "end",
		onAddToChat: fn(),
		onCopied: fn(),
		width: 640,
	},
} satisfies Meta<typeof SelectedReply>;

export default meta;
type Story = StoryObj<typeof meta>;

async function toolbar() {
	const found = await within(document.body).findByRole("toolbar", {
		name: "Selection actions",
	});
	await waitFor(() => expect(found).toBeVisible());
	return found;
}

export const AtEndOfSelection: Story = {
	play: async ({ args }) => {
		await userEvent.click(
			within(await toolbar()).getByRole("button", { name: "Add to chat" }),
		);
		await expect(args.onAddToChat).toHaveBeenCalledTimes(1);
	},
};

/** The toolbar stays inside the pane when the selection is at its left edge. */
export const AtStartNarrow: Story = {
	args: { anchorAt: "start", width: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = canvasElement.querySelector("[data-story-pane]");
		const box = (pane as HTMLElement).getBoundingClientRect();
		const rect = (await toolbar()).getBoundingClientRect();
		await expect(rect.left).toBeGreaterThanOrEqual(box.left);
		await expect(rect.right).toBeLessThanOrEqual(box.right);
	},
};

export const Wide: Story = { args: { width: WIDE_PANE_PX } };
