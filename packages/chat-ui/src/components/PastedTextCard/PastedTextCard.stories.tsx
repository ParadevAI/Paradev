import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { PASTED_TEXT_ACTION_CLASS, PastedTextCard } from "./PastedTextCard";

const STACK_TRACE = `TypeError: Cannot read properties of undefined (reading 'workspaceId')
    at resolveWorkspace (packages/host-service/src/workspaces/resolve.ts:42:27)
    at async createTerminal (packages/host-service/src/terminals/create.ts:118:21)
    at async Object.handler (packages/host-service/src/router/terminals.ts:64:12)
    at async resolveMiddleware (node_modules/@trpc/server/dist/index.mjs:421:22)`;

const CI_LOG = `bun test v1.3.4
packages/chat-ui/src/components/ChatMarkdown/ChatMarkdown.test.tsx:
(pass) ChatMarkdown > renders a closed fence as code [4.21ms]
(pass) ChatMarkdown > keeps an unclosed emphasis mark literal when complete [1.03ms]
(fail) ChatMarkdown > separates two ordered lists split by a paragraph [2.88ms]
  expected 2 lists, received 1`;

const meta = {
	title: "Chat/PastedTextCard",
	component: PastedTextCard,
	args: { text: STACK_TRACE },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof PastedTextCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SeveralLines: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("5 lines")).toBeVisible();
	},
};

export const SingleLine: Story = {
	args: {
		text: 'error: relation "workspace_tags" does not exist',
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("1 line")).toBeVisible();
	},
};

export const Removable: Story = {
	args: { text: CI_LOG, onRemove: fn() },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Remove pasted text",
			}),
		);
		await expect(args.onRemove).toHaveBeenCalledTimes(1);
	},
};

export const WithAction: Story = {
	args: {
		text: CI_LOG,
		sourceText: CI_LOG,
		action: (
			<button className={PASTED_TEXT_ACTION_CLASS} type="button">
				View
			</button>
		),
	},
};

export const LongFirstLine: Story = {
	args: {
		text: `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory while indexing /Users/dev/workplace/monorepo/node_modules
 1: 0x1048b8a34 node::Abort()
 2: 0x1048b8c18 node::ModifyCodeGenerationFromStrings()`,
		onRemove: fn(),
	},
};
