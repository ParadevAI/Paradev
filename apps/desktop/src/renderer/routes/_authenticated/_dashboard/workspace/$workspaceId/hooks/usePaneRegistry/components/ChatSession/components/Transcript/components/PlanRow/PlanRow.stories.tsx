import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Plan } from "@superset/chat/protocol";
import {
	expectBreaksAtSeparators,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import {
	expectMinWidth,
	NARROW_PANE_PX,
	Pane,
	STORY_TIME_MS,
	storyPane,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { PlanRow } from "./PlanRow";

function plan(entries: Plan["entries"]): Plan {
	return {
		id: "plan-1",
		kind: "plan",
		startedAtMs: STORY_TIME_MS,
		entries,
	};
}

const MIXED = plan([
	{ text: "Read the checkout form and its tests", status: "completed" },
	{ text: "Move address validation into a hook", status: "in_progress" },
	{ text: "Add a test for an empty postcode", status: "pending" },
	{ text: "Run the desktop typecheck", status: "pending" },
]);

const LONG = plan([
	{
		text: "Trace why the session list reloads twice after a workspace is archived, starting from the archive mutation in the host service and following every invalidation it triggers in the renderer, then remove the duplicate one",
		status: "in_progress",
	},
	{
		text: "packages/host-service/src/router/workspaces/archive/archiveWorkspaceAndRemoveWorktreeFromDisk.ts",
		status: "pending",
	},
	{ text: "Confirm the fix", status: "pending" },
]);

const MANY = plan(
	Array.from({ length: 24 }, (_, index) => ({
		text: `Update the translation catalog for locale ${index + 1} and check the plural forms`,
		status: index < 10 ? "completed" : index === 10 ? "in_progress" : "pending",
	})),
);

const meta = {
	component: PlanRow,
	args: { item: MIXED },
	decorators: [
		(Story, { parameters }) => (
			<Pane width={parameters.paneWidth ?? 640}>
				<Story />
			</Pane>
		),
	],
} satisfies Meta<typeof PlanRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Mixed: Story = { tags: ["screenshot"] };

export const AllPending: Story = {
	args: {
		item: plan(MIXED.entries.map((entry) => ({ ...entry, status: "pending" }))),
	},
};

export const AllCompleted: Story = {
	args: {
		item: plan(
			MIXED.entries.map((entry) => ({ ...entry, status: "completed" })),
		),
	},
};

export const Empty: Story = { args: { item: plan([]) } };

export const ManyEntries: Story = { args: { item: MANY } };

/** A long path entry wraps inside the card. */
export const LongEntriesNarrow: Story = {
	tags: ["screenshot"],
	args: { item: LONG },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		const pane = storyPane(canvasElement);
		expectSoundLayout(pane.firstElementChild as Element, pane);
		const entries = pane.querySelectorAll("[data-find-item]");
		for (const entry of [entries[0], entries[1]]) {
			expectMinWidth(entry as Element, 200);
			expectBreaksAtSeparators(entry as Element);
		}
	},
};

export const LongEntriesWide: Story = {
	args: { item: LONG },
	parameters: { paneWidth: WIDE_PANE_PX },
};
