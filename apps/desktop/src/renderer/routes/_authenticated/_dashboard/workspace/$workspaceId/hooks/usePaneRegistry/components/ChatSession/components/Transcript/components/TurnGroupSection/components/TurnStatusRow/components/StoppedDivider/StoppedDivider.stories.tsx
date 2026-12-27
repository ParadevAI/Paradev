import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../../../ToolCallRow/storyChecks";
import { StoppedDivider } from "./StoppedDivider";

const meta = {
	component: StoppedDivider,
	decorators: [paneDecorator],
	args: { userStop: "response" },
} satisfies Meta<typeof StoppedDivider>;

export default meta;
type Story = StoryObj<typeof meta>;

export const StoppedResponse: Story = {};

export const StoppedAtToolCall: Story = { args: { userStop: "tool_use" } };

export const StoppedUnknown: Story = { args: { userStop: undefined } };

export const Narrow: Story = {
	args: { userStop: "tool_use" },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};
