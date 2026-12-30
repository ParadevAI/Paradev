import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import type {
	ChecksTally,
	PullRequestCheck,
} from "../../../../../../utils/pullRequest";
import { ChecksSection } from "./ChecksSection";

const FAILING: PullRequestCheck[] = ["CI / Test", "CI / Typecheck"].map(
	(name) => ({
		name,
		status: "COMPLETED",
		conclusion: "FAILURE",
		isRequired: true,
		startedAt: new Date("2026-08-15T15:30:00Z"),
		completedAt: new Date("2026-08-15T15:33:00Z"),
		detailsUrl: null,
	}),
);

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
	title: "pull-request/ChecksSection",
	component: ChecksSection,
	parameters: { fullBleed: true },
	render: (args) => (
		<View className="px-4">
			<ChecksSection {...args} />
		</View>
	),
	args: {
		tally: tally({ passed: 12 }),
		onOpenChecks: action("open checks"),
		onOpenCheck: action("open check"),
	},
} satisfies Meta<typeof ChecksSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AllPassed: Story = {};

export const Running: Story = {
	args: { tally: tally({ passed: 9, running: 3 }) },
};

export const Failed: Story = {
	args: { tally: tally({ passed: 10, failed: 2, failing: FAILING }) },
};

/** Every check failed, so there is nothing more to view. */
export const OnlyFailures: Story = {
	args: { tally: tally({ total: 2, failed: 2, failing: FAILING }) },
};

export const AllSkipped: Story = { args: { tally: tally({ ignored: 12 }) } };
