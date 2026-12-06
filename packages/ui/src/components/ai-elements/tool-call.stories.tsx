import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileSearchIcon } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { ToolCall } from "./tool-call";

const meta = {
	title: "AI Elements/ToolCall",
	component: ToolCall,
	args: {
		icon: FileSearchIcon,
		title: "Searched",
		subtitle: "parseWorktreeList",
		isPending: false,
		isError: false,
	},
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof ToolCall>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Complete: Story = {};

export const Pending: Story = {
	args: { title: "Searching", isPending: true },
};

export const TitleOnly: Story = {
	args: { title: "Listed workspaces", subtitle: undefined },
};

export const Failed: Story = {
	args: {
		title: "Read",
		subtitle: "apps/desktop/src/main/missing-module.ts",
		isError: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Read")).toHaveClass("text-destructive");
		await expect(canvas.getByRole("img", { name: "Failed" })).toBeVisible();
	},
};

export const ClickableSubtitle: Story = {
	args: {
		title: "Edited",
		subtitle: "packages/shared/src/retry/retry.ts",
		onClick: fn(),
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByText("packages/shared/src/retry/retry.ts"),
		);
		await expect(args.onClick).toHaveBeenCalledTimes(1);
	},
};

export const LongSubtitle: Story = {
	args: {
		title: "Read",
		subtitle:
			"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/WorkspaceSidebar/components/WorkspaceSidebarHeader/WorkspaceSidebarHeader.tsx",
	},
	decorators: [
		(Story) => (
			<div className="w-80">
				<Story />
			</div>
		),
	],
};
