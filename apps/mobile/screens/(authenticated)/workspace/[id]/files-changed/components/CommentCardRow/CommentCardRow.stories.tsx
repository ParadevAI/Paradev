import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import type { DraftComment } from "../../../stores/draftCommentsStore";
import { CommentCardRow } from "./CommentCardRow";

const LINE_COMMENT: DraftComment = {
	id: "draft-1",
	path: "apps/desktop/src/renderer/stores/tabs/store.ts",
	side: "new",
	line: 142,
	lineText: "	const pane = state.panes[paneId];",
	lineType: "add",
	body: "Can this read the pane before the tab closes? It looks like it races with removeTab.",
	createdAt: 1_786_000_000_000,
};

const FILE_COMMENT: DraftComment = {
	...LINE_COMMENT,
	id: "draft-2",
	line: 0,
	lineText: "",
	lineType: "file",
	body: "Split this file: the selectors and the actions change for different reasons.",
};

const meta = {
	title: "workspace/CommentCardRow",
	component: CommentCardRow,
	parameters: { fullBleed: true },
	args: {
		comment: LINE_COMMENT,
		stale: false,
		orphaned: false,
		onLongPress: action("open comment menu"),
	},
} satisfies Meta<typeof CommentCardRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const LineComment: Story = {};

export const FileComment: Story = { args: { comment: FILE_COMMENT } };

/** The anchored line changed after the comment was written. */
export const LineChanged: Story = { args: { stale: true } };

/** The anchored file is gone from the changeset, so the card names it. */
export const Orphaned: Story = { args: { orphaned: true, stale: true } };

export const LongBody: Story = {
	args: {
		comment: {
			...LINE_COMMENT,
			body: "This handler runs on every keystroke and rebuilds the whole diff list. On a 2,000-line file that is a visible stall on an iPhone 12. Debounce it, or keep the rows for files that did not change and only rebuild the one that did.",
		},
	},
};

export const OrphanedLongPath: Story = {
	args: {
		orphaned: true,
		stale: true,
		comment: {
			...LINE_COMMENT,
			path: "apps/mobile/screens/(authenticated)/workspace/[id]/pull-request/[pullRequestId]/components/PullRequestCard/PullRequestCard.tsx",
		},
	},
};
