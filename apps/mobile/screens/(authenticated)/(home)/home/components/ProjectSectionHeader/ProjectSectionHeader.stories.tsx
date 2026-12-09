import type { Meta, StoryObj } from "@storybook/react-native";
import { Box } from "lucide-react-native";
import { action } from "storybook/actions";
import { Icon } from "@/components/ui/icon";
import { ProjectSectionHeader } from "./ProjectSectionHeader";

const meta = {
	title: "home/ProjectSectionHeader",
	component: ProjectSectionHeader,
	parameters: { fullBleed: true },
	args: {
		name: "superset",
		count: 4,
		collapsed: false,
		onToggle: action("toggle"),
		onNewWorkspace: action("new workspace"),
	},
} satisfies Meta<typeof ProjectSectionHeader>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const Collapsed: Story = { args: { collapsed: true } };

export const CollapsedFailed: Story = {
	args: { collapsed: true, attention: "failed" },
};

/** A Cloud repository or an offline host: no "+". */
export const WithoutNewWorkspace: Story = {
	args: { name: "acme/web-dashboard", onNewWorkspace: undefined },
};

export const NoProject: Story = {
	args: {
		name: "No project",
		count: 2,
		icon: <Icon as={Box} className="text-muted-foreground size-4" />,
	},
};

export const LongName: Story = {
	args: { name: "customer-onboarding-service-monorepo-legacy", count: 1284 },
};
