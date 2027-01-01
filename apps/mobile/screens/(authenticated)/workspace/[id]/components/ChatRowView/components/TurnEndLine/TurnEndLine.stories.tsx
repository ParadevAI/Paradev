import type { Meta, StoryObj } from "@storybook/react-native";
import { TurnEndLine } from "./TurnEndLine";

const meta = {
	title: "workspace/TurnEndLine",
	component: TurnEndLine,
	args: { durationMs: 8_000, stopped: false },
} satisfies Meta<typeof TurnEndLine>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Seconds: Story = {};

export const Minutes: Story = { args: { durationMs: 95_000 } };

export const StoppedByUser: Story = {
	args: { durationMs: 95_000, stopped: true },
};
