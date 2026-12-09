import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import type { ChangesetFile } from "../../../hooks/useWorkspaceChangeset";
import { FileHeaderRow } from "./FileHeaderRow";

const FILE: ChangesetFile = {
	path: "apps/mobile/lib/voice/voiceStore.ts",
	status: "modified",
	additions: 24,
	deletions: 7,
	source: "against-base",
};

const meta = {
	title: "workspace/FileHeaderRow",
	component: FileHeaderRow,
	parameters: { fullBleed: true },
	args: {
		file: FILE,
		expanded: false,
		viewed: false,
		onToggle: action("toggle"),
		onCopyPath: action("copy path"),
		onViewFile: action("view file"),
		onAddComment: action("add file comment"),
		onDelete: action("delete file"),
		onToggleViewed: action("toggle viewed"),
	},
} satisfies Meta<typeof FileHeaderRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {};

export const Expanded: Story = { args: { expanded: true } };

export const Viewed: Story = { args: { expanded: true, viewed: true } };

/** The path is cut to one line before the menu and the viewed toggle. */
export const LongPath: Story = {
	args: {
		file: {
			...FILE,
			path: "apps/mobile/screens/(authenticated)/workspace/[id]/pull-request/[pullRequestId]/components/PullRequestCard/components/ReviewersRow/ReviewersRow.tsx",
		},
	},
};
