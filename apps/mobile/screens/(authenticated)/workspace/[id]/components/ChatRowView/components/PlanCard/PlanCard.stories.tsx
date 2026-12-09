import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { RELEASE_PLAN } from "../../fixtures";
import { PlanCard } from "./PlanCard";

const meta = {
	title: "workspace/PlanCard",
	component: PlanCard,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: { plan: RELEASE_PLAN },
} satisfies Meta<typeof PlanCard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Done, in progress and pending entries. */
export const InProgress: Story = {};

export const AllDone: Story = {
	args: {
		plan: {
			...RELEASE_PLAN,
			entries: RELEASE_PLAN.entries.map((entry) => ({
				...entry,
				status: "completed" as const,
			})),
		},
	},
};

export const LongEntries: Story = {
	args: {
		plan: {
			...RELEASE_PLAN,
			entries: [
				{
					text: "Move the cloud workspace status writes into one transaction so wake, stop and archive cannot race each other",
					status: "completed",
				},
				{
					text: "Model-check the sleep state machine with TLA+ after the change and keep the trace for the pull request description",
					status: "in_progress",
				},
			],
		},
	},
};
