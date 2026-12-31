import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { ProjectGroupHeader } from "./ProjectGroupHeader";

const section = {
	count: 4,
	collapsed: false,
	attention: null,
	onToggle: action("toggle"),
};

const meta = {
	title: "home/ProjectGroupHeader",
	component: ProjectGroupHeader,
	parameters: { fullBleed: true },
	args: { name: "Client work", section },
} satisfies Meta<typeof ProjectGroupHeader>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const CollapsedFailed: Story = {
	args: { section: { ...section, collapsed: true, attention: "failed" } },
};

export const LongName: Story = {
	args: {
		name: "Everything the platform team agreed to look at before the next planning week",
	},
};

/** The label above the projects that are in no section. */
export const Ungrouped: Story = {
	args: { name: "Projects", section: undefined },
};
