import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { rootPlace } from "../../../../../../../../utils/filePlace";
import { LONG_PATH } from "../../../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "../../../../../ToolCallRow/storyChecks";
import { ChangedFileRow } from "./ChangedFileRow";

const meta = {
	component: ChangedFileRow,
	decorators: [paneDecorator],
	args: {
		kind: "modified",
		place: rootPlace("/repo", "src/cart/total.ts"),
		stats: { additions: 3, deletions: 3 },
		onReview: fn(),
		onOpen: fn(),
	},
} satisfies Meta<typeof ChangedFileRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Modified: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Open file" }),
		);
		await expect(args.onOpen).toHaveBeenCalled();
	},
};

export const Added: Story = { args: { kind: "added" } };

/** A deleted file cannot be opened: the arrow hides. */
export const Deleted: Story = { args: { kind: "deleted" } };

export const NoStats: Story = { args: { stats: null } };

export const RootFile: Story = {
	args: { place: rootPlace("/repo", "README.md") },
};

/** Nothing to review or open: the row is inert. */
export const NoActions: Story = {
	args: { onReview: undefined, onOpen: undefined },
};

export const ContextMenu: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.pointer({
			keys: "[MouseRight]",
			target: within(canvasElement).getByRole("button", {
				name: /total\.ts/,
			}),
		});
		await waitFor(() =>
			expect(within(document.body).getByRole("menu")).toBeVisible(),
		);
	},
};

export const LongPathNarrow: Story = {
	args: {
		kind: "added",
		place: rootPlace("/repo", LONG_PATH.slice(1)),
		stats: { additions: 12_840, deletions: 0 },
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongPathWide: Story = {
	args: LongPathNarrow.args,
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
