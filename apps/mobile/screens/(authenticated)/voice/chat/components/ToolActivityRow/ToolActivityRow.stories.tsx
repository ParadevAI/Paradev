import type { Meta, StoryObj } from "@storybook/react-native";
import { ToolActivityRow } from "./ToolActivityRow";

const meta = {
	title: "voice/ToolActivityRow",
	component: ToolActivityRow,
	args: {
		name: "read_session",
		subject: "mobile-storybook-stories",
		status: "running",
	},
} satisfies Meta<typeof ToolActivityRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Running: Story = {};

export const Done: Story = { args: { status: "done" } };

export const Failed: Story = {
	args: { name: "restart_workspace", status: "failed" },
};

/** A tool with no subject. */
export const NoSubject: Story = {
	args: { name: "list_workspaces", subject: null, status: "done" },
};

/** A tool that names a subject, called without one. */
export const MissingSubject: Story = {
	args: { name: "read_session", subject: null, status: "done" },
};

/** A tool the app has no words for shows its raw name. */
export const UnknownTool: Story = {
	args: { name: "search_linear_issues", subject: null, status: "done" },
};
