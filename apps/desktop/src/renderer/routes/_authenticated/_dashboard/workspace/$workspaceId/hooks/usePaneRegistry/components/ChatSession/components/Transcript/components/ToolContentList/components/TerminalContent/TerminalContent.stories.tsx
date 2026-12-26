import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	LONG_PATH,
	LONG_WORD,
	longTerminalContent,
	terminalContent,
} from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "../../../ToolCallRow/storyChecks";
import { TerminalContent } from "./TerminalContent";

const meta = {
	component: TerminalContent,
	decorators: [paneDecorator],
	args: { content: terminalContent() },
} satisfies Meta<typeof TerminalContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Succeeded: Story = {};

export const Failed: Story = {
	args: {
		content: terminalContent({
			command: "bun run typecheck",
			output:
				"src/cart/total.ts(3,40): error TS2339: Property 'quantity' does not exist on type 'Item'.",
			exitCode: 2,
		}),
	},
};

export const Running: Story = {
	args: {
		streaming: true,
		content: terminalContent({ exitCode: undefined, output: " 4 pass" }),
	},
};

export const NoOutput: Story = {
	args: { content: terminalContent({ command: "mkdir -p dist", output: "" }) },
};

export const NoExitCode: Story = {
	args: { content: terminalContent({ exitCode: undefined }) },
};

export const Truncated: Story = {
	args: { content: { ...longTerminalContent, truncated: true } },
};

export const ManyLines: Story = { args: { content: longTerminalContent } };

/** Output past 20,000 characters keeps only its end and says so. */
export const ClippedByLength: Story = {
	args: {
		content: terminalContent({
			output: "build step finished\n".repeat(1_500),
		}),
	},
};

export const LongCommandNarrow: Story = {
	args: {
		content: terminalContent({
			command: `bun run scripts/report.ts --project ${LONG_WORD} --out ${LONG_PATH}`,
			output: `${LONG_WORD}\nwrote ${LONG_PATH}`,
			exitCode: 1,
		}),
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongCommandWide: Story = {
	args: LongCommandNarrow.args,
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
