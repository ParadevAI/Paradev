import type { Meta, StoryObj } from "@storybook/react-vite";
import { withSettingsShell } from "../../fixtures";
import { MemberSummary } from "./MemberSummary";

const total = {
	workspaces: null,
	boots: 14,
	failedBoots: 0,
	hours: 31.5,
	gbHours: 252,
	usageUsd: 15.12,
};

/** What a member sees in place of the organization's allowance card. */
const meta = {
	title: "Cloud usage/Member summary",
	component: MemberSummary,
	decorators: [withSettingsShell],
	args: { total, workspaces: 3, span: "period" },
} satisfies Meta<typeof MemberSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ThisPeriod: Story = {};

export const OneWorkspace: Story = { args: { workspaces: 1 } };

/** An organization with no billing periods counts the last 30 days. */
export const LastThirtyDays: Story = { args: { span: "lastDays" } };

/** A custom date range counts the workspaces in that range. */
export const CustomRange: Story = { args: { span: "range" } };

/** Until the workspaces are counted, the card says only what was used. */
export const WorkspacesNotCounted: Story = { args: { workspaces: null } };

/** Under a cent: "<$0.01", not "$0.00". */
export const TinyUsage: Story = {
	args: { total: { ...total, gbHours: 0.05, usageUsd: 0.003 }, workspaces: 1 },
};
