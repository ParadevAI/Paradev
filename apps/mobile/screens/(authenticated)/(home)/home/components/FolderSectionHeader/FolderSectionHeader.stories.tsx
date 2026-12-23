import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { FolderSectionHeader } from "./FolderSectionHeader";

const BLUE = "#3b82f6";

const meta = {
	title: "home/FolderSectionHeader",
	component: FolderSectionHeader,
	parameters: { fullBleed: true },
	args: {
		name: "Release 2.4",
		color: null,
		count: 5,
		collapsed: false,
		onToggle: action("toggle"),
	},
} satisfies Meta<typeof FolderSectionHeader>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const CollapsedNeedsInput: Story = {
	args: { collapsed: true, attention: "permission" },
};

export const WithColor: Story = {
	args: {
		color: BLUE,
		bar: { color: BLUE, joinTop: false, joinBottom: true },
	},
};

/** Its actions: rename, set colour, delete. */
export const WithMenu: Story = {
	args: {
		color: BLUE,
		bar: { color: BLUE, joinTop: false, joinBottom: true },
		menu: {
			onRename: action("rename"),
			onSetColor: action("set color"),
			onDelete: action("delete"),
		},
	},
};

export const LongName: Story = {
	args: {
		name: "Customer escalations from the enterprise pilot",
		count: 31,
		collapsed: true,
	},
};
