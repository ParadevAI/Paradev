import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ExpanderRow } from "./ExpanderRow";

const PATH = "packages/host-service/src/trpc/router/git/git.ts";

function gap(newStart: number, newEnd: number) {
	return {
		kind: "expander" as const,
		key: `${PATH}@@gap:${newStart}`,
		path: PATH,
		gap: { newStart, newEnd, delta: 0 },
	};
}

const meta = {
	title: "workspace/ExpanderRow",
	component: ExpanderRow,
	parameters: { fullBleed: true },
	args: {
		row: gap(48, 59),
		onExpand: action("expand"),
	},
} satisfies Meta<typeof ExpanderRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/** A short gap opens in one tap. */
export const ShortGap: Story = {};

export const OneHiddenLine: Story = { args: { row: gap(48, 48) } };

/** A long gap gets step buttons on each side and the count in the middle. */
export const LongGap: Story = { args: { row: gap(48, 311) } };
