import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ChatPaneActionsProvider } from "../../../../../../../../providers/ChatPaneActionsProvider";
import { LONG_PATH } from "../../../../../ToolCallRow/fixtures";
import {
	expectEllipsisWhereCut,
	expectLaidOut,
	expectReadsInOrder,
	NARROW_PANE,
	paneDecorator,
} from "../../../../../ToolCallRow/storyChecks";
import { DiffCardHeader } from "./DiffCardHeader";

const openFile = fn();

const meta = {
	component: DiffCardHeader,
	decorators: [
		paneDecorator,
		(Story, { parameters }) =>
			parameters.noPane ? (
				<Story />
			) : (
				<ChatPaneActionsProvider openFile={openFile}>
					<Story />
				</ChatPaneActionsProvider>
			),
	],
	args: {
		path: "/repo/src/cart/total.ts",
		stats: { additions: 3, deletions: 3 },
	},
} satisfies Meta<typeof DiffCardHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OpensFile: Story = {
	tags: ["screenshot"],
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "total.ts" }),
		);
		await expect(openFile).toHaveBeenLastCalledWith("/repo/src/cart/total.ts");
	},
};

/** With no workspace to open into, the name is plain text. */
export const NotOpenable: Story = { parameters: { noPane: true } };

export const NoStats: Story = { args: { stats: null } };

export const NoDirectory: Story = { args: { path: "README.md" } };

export const BigStats: Story = {
	args: { stats: { additions: 128_400, deletions: 96_210 } },
};

export const LongDirectoryNarrow: Story = {
	tags: ["screenshot"],
	args: {
		path: `${LONG_PATH.slice(0, LONG_PATH.lastIndexOf("/"))}/index.ts`,
		stats: { additions: 1_204, deletions: 988 },
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await expectLaidOut(canvasElement);
		const name = within(canvasElement).getByText("index.ts");
		await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
	},
};

export const LongFileNameNarrow: Story = {
	args: { path: LONG_PATH, stats: { additions: 1_204, deletions: 988 } },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await expectLaidOut(canvasElement);
		await expectEllipsisWhereCut(canvasElement);
	},
};

/** A name that ends in punctuation keeps it at the end, in the right-to-left truncating box. */
export const NameEndsInPunctuation: Story = {
	args: { path: "/repo/docs/backup~" },
	play: async ({ canvasElement }) => {
		await expectReadsInOrder(
			within(canvasElement).getByRole("button", { name: "backup~" }),
		);
	},
};

export const NameEndsInPunctuationNotOpenable: Story = {
	args: { path: "/repo/config/settings.json~" },
	parameters: { noPane: true },
	play: async ({ canvasElement }) => {
		await expectReadsInOrder(within(canvasElement).getByText("settings.json~"));
	},
};
