import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	LONG_PATH,
	LONG_WORD,
} from "../../../../../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../../../../../ToolCallRow/storyChecks";
import { SignInCommand } from "./SignInCommand";

const meta = {
	component: SignInCommand,
	decorators: [paneDecorator],
	args: { command: "claude auth login" },
} satisfies Meta<typeof SignInCommand>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithCommand: Story = {};

/** The agent gave no command: only the advice shows. */
export const NoCommand: Story = { args: { command: undefined } };

export const LongCommandNarrow: Story = {
	args: { command: `${LONG_PATH} auth login --profile ${LONG_WORD}` },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
