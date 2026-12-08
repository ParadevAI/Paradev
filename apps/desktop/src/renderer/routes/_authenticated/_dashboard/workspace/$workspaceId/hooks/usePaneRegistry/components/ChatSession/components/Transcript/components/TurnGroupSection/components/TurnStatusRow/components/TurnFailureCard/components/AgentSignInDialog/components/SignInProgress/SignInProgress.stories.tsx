import type { Meta, StoryObj } from "@storybook/react-vite";
import { LONG_SENTENCE } from "../../../../../../../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../../../../../../../ToolCallRow/storyChecks";
import { SignInProgress } from "./SignInProgress";

const meta = {
	component: SignInProgress,
	decorators: [paneDecorator],
	args: { title: "Signing in…", children: "Checking with the provider." },
} satisfies Meta<typeof SignInProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SigningIn: Story = {};

export const Restarting: Story = {
	args: {
		title: "Restarting Claude…",
		children: "Your chat history stays. Only the agent restarts.",
	},
};

export const LongTextNarrow: Story = {
	args: { title: LONG_SENTENCE, children: LONG_SENTENCE },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
