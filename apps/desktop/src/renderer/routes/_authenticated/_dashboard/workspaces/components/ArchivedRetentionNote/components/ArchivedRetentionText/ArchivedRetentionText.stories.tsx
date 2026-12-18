import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArchivedRetentionText } from "./ArchivedRetentionText";

const meta = {
	component: ArchivedRetentionText,
	args: {
		retentionHours: 1,
		workspaces: [{ hostType: "local-device", archiveReason: "user" }],
	},
} satisfies Meta<typeof ArchivedRetentionText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneHour: Story = {};
export const OneDay: Story = { args: { retentionHours: 24 } };
export const MixedArchives: Story = {
	args: {
		workspaces: [
			...meta.args.workspaces,
			{ hostType: "cloud", archiveReason: "user" },
		],
	},
};
