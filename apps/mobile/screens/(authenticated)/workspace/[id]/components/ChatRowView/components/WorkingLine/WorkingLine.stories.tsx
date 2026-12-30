import type { Meta, StoryObj } from "@storybook/react-native";
import { STARTED_AT_MS } from "../../fixtures";
import { WorkingLine } from "./WorkingLine";

const working = {
	startedAtMs: STARTED_AT_MS,
	phase: "working" as const,
	live: true,
	inputRequested: false,
};

const meta = {
	title: "workspace/WorkingLine",
	component: WorkingLine,
	args: { working },
} satisfies Meta<typeof WorkingLine>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The clock counts from the turn's start and the line pulses. */
export const Working: Story = {};

/** A stored or unconnected copy: the turn can have ended since, so nothing counts. */
export const NotConnected: Story = {
	args: { working: { ...working, live: false } },
};

/** The agent asked something but works on without the answer. */
export const InputRequested: Story = {
	args: { working: { ...working, inputRequested: true } },
};

/** The turn is blocked on the user, so nothing counts or moves. */
export const WaitingForInput: Story = {
	args: { working: { ...working, phase: "input" } },
};

/** Only background work keeps the turn open. */
export const WaitingOnBackground: Story = {
	args: { working: { ...working, phase: "background" } },
};
