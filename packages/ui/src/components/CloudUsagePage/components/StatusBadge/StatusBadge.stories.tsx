import type { Meta, StoryObj } from "@storybook/react-vite";
import { StatusBadge } from "./StatusBadge";

/** A state that needs attention is a badge; a quiet one is plain text. */
const meta = {
	title: "Cloud usage/Status badge",
	component: StatusBadge,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background p-6 text-foreground">
				<Story />
			</div>
		),
	],
	args: { workspace: { status: "awake", deleted: false } },
} satisfies Meta<typeof StatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Awake: Story = {};
export const Ready: Story = {
	args: { workspace: { status: "ready", deleted: false } },
};
export const Provisioning: Story = {
	args: { workspace: { status: "provisioning", deleted: false } },
};
export const Failed: Story = {
	args: { workspace: { status: "failed", deleted: false } },
};
export const Asleep: Story = {
	args: { workspace: { status: "asleep", deleted: false } },
};
export const Archived: Story = {
	args: { workspace: { status: "archived", deleted: false } },
};
/** A deleted workspace reads "Deleted" whatever its last status was. */
export const Deleted: Story = {
	args: { workspace: { status: "awake", deleted: true } },
};
