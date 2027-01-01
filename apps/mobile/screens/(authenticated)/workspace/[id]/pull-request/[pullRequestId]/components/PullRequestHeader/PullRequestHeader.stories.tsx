import type { Meta, StoryObj } from "@storybook/react-native";
import { SCENARIOS, type ScenarioName } from "../fixtures";
import { PullRequestHeader } from "./PullRequestHeader";

const meta = {
	title: "pull-request/Header",
	parameters: { fullBleed: true },
	argTypes: { name: { control: "select", options: Object.keys(SCENARIOS) } },
	render: ({ name, title }) => (
		<PullRequestHeader
			pullRequest={{
				...SCENARIOS[name].pullRequest,
				...(title ? { title } : {}),
			}}
			queued={SCENARIOS[name].mergeability.queue !== null}
		/>
	),
} satisfies Meta<{ name: ScenarioName; title?: string }>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Open: Story = { args: { name: "openReadyNoCi" } };
export const Draft: Story = { args: { name: "draftConflicts" } };
export const Closed: Story = { args: { name: "closed" } };
export const Merged: Story = { args: { name: "merged" } };
export const Queued: Story = { args: { name: "queued" } };
export const LongTitle: Story = { args: { name: "openApprovedChecksRunning" } };

/** Past three lines the title is cut, and the number goes with it. */
export const TitlePastThreeLines: Story = {
	args: {
		name: "openReadyNoCi",
		title:
			"refactor(mobile): read cloud workspace rows through one hook so the home list, the search screen and the workspace screen agree on what is archived, asleep or failed",
	},
};
