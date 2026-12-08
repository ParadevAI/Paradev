import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Item } from "@superset/chat/protocol";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, userEvent, within } from "storybook/test";
import {
	expectContentInside,
	NARROW_PANE_PX,
	Pane,
	STORY_TIME_MS,
	storyPane,
	WIDE_PANE_PX,
} from "../../utils/messageRowStories";
import { UnknownItemRow } from "./UnknownItemRow";

const SMALL: Item = {
	id: "item-handoff",
	kind: "session_handoff",
	startedAtMs: STORY_TIME_MS,
};

const LARGE = {
	id: "item-usage-report",
	kind: "usage_report_with_a_very_long_kind_name_from_a_newer_agent",
	startedAtMs: STORY_TIME_MS,
	completedAtMs: STORY_TIME_MS + 4200,
	inputTokens: 182_340,
	outputTokens: 9_120,
	cacheReadPath:
		"/Users/dev/.cache/agent/sessions/7f3c2a91-0d4e-4b8a-9a61-2f5c8e0b1d77/usage/2026-11-18T14-32-00Z.jsonl",
	models: ["opus", "sonnet", "haiku"],
} as Item;

const meta = {
	component: UnknownItemRow,
	args: { item: SMALL },
	decorators: [
		(Story, { parameters }) => (
			<Pane width={parameters.paneWidth ?? 640}>
				<Story />
			</Pane>
		),
	],
} satisfies Meta<typeof UnknownItemRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {};

export const Expanded: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByText(/Unsupported item/));
		await expect(storyPane(canvasElement).querySelector("pre")).toBeVisible();
	},
};

/** The long kind in the summary wraps inside the card. */
export const LargeItemNarrow: Story = {
	args: { item: LARGE },
	parameters: { paneWidth: NARROW_PANE_PX },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByText(/Unsupported item/));
		const pane = storyPane(canvasElement);
		await expect(pane.querySelector("pre")).toBeVisible();
		expectContentInside(pane);
		expectSoundLayout(pane.querySelector("details") as Element, pane);
	},
};

export const LargeItemWide: Story = {
	args: { item: LARGE },
	parameters: { paneWidth: WIDE_PANE_PX },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByText(/Unsupported item/));
	},
};
