import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	ChatPaneActionsProvider,
	type OpenLink,
} from "../../../../../../providers/ChatPaneActionsProvider";
import { LONG_PATH, LONG_WORD } from "../../fixtures";
import { expectLaidOut, NARROW_PANE, paneDecorator } from "../../storyChecks";
import { ShellIntentTitle } from "./ShellIntentTitle";

const openLink = fn<OpenLink>(() => true);

const meta = {
	component: ShellIntentTitle,
	decorators: [
		(Story) => (
			<span className="flex min-w-0 items-center gap-1.5 text-foreground/50 text-sm">
				<Story />
			</span>
		),
		paneDecorator,
		(Story, { parameters }) =>
			parameters.noPane ? (
				<Story />
			) : (
				<ChatPaneActionsProvider openLink={openLink}>
					<Story />
				</ChatPaneActionsProvider>
			),
	],
	args: {
		intent: { verb: "read", path: "src/cart/total.ts", startLine: 120 },
		running: false,
		verb: "Read",
	},
} satisfies Meta<typeof ShellIntentTitle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Read: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await expect(openLink.mock.lastCall?.[0]).toBe("src/cart/total.ts:120");
	},
};

export const Reading: Story = { args: { running: true, verb: "Reading" } };

export const AbsolutePath: Story = {
	args: { intent: { verb: "read", path: "/repo/src/cart/total.ts" } },
};

export const Search: Story = {
	args: {
		intent: { verb: "search", query: "useQueue", path: "src" },
		verb: "Searched",
	},
};

export const SearchWithoutPath: Story = {
	args: { intent: { verb: "search", query: "useQueue" }, verb: "Searched" },
};

export const ListDirectory: Story = {
	args: { intent: { verb: "list", path: "src/components" }, verb: "Listed" },
};

export const Write: Story = {
	args: { intent: { verb: "write", path: "notes/report.md" }, verb: "Wrote" },
};

/** Without a pane to open into, the chip is plain text. */
export const NotOpenable: Story = { parameters: { noPane: true } };

export const LongPathNarrow: Story = {
	args: { intent: { verb: "read", path: LONG_PATH.slice(1), startLine: 4012 } },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongQueryNarrow: Story = {
	args: {
		intent: { verb: "search", query: LONG_WORD, path: LONG_PATH.slice(1) },
		verb: "Searched",
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
