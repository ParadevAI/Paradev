import type { Meta, StoryObj } from "@storybook/react-vite";
import { ToolInterrupted } from "./tool-interrupted";

const meta = {
	title: "AI Elements/ToolInterrupted",
	component: ToolInterrupted,
	args: { toolName: "Bash" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof ToolInterrupted>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NameOnly: Story = {};

export const WithSubtitle: Story = {
	args: { subtitle: "bun run --cwd apps/desktop dev" },
};

export const LongSubtitle: Story = {
	args: {
		toolName: "Edit",
		subtitle:
			"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/WorkspaceSidebar/WorkspaceSidebar.tsx",
	},
	decorators: [
		(Story) => (
			<div className="w-80">
				<Story />
			</div>
		),
	],
};
