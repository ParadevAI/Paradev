import type { Meta, StoryObj } from "@storybook/react-native";
import type { ChecksTally } from "../../../../../../utils/pullRequest";
import { ChecksRing } from "./ChecksRing";

const tally = (overrides: Partial<ChecksTally>): ChecksTally => ({
	total: 12,
	passed: 0,
	failed: 0,
	needsAction: 0,
	running: 0,
	ignored: 0,
	failing: [],
	...overrides,
});

const meta = {
	title: "pull-request/ChecksRing",
	component: ChecksRing,
	args: { tally: tally({ passed: 9, running: 3 }), size: 52 },
} satisfies Meta<typeof ChecksRing>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Running: Story = {};

export const AllPassed: Story = { args: { tally: tally({ passed: 12 }) } };

export const SomeFailed: Story = {
	args: { tally: tally({ passed: 7, failed: 2, ignored: 1, running: 2 }) },
};

/** No checks yet: only the track. */
export const Empty: Story = { args: { tally: tally({ total: 0 }) } };

/** The size a card row uses. */
export const RowSize: Story = { args: { size: 26 } };
