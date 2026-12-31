import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, within } from "storybook/test";
import { WorkspaceMoveBanner } from "./WorkspaceMoveBanner";

const meta = {
	component: WorkspaceMoveBanner,
	args: { workspaceId: "source" },
	decorators: [
		(Story, { args: { workspaceId } }) => {
			const utils = cloudTrpc.useUtils();
			useState(() =>
				utils.workspaceMove.latest.setData(
					{ workspaceId, anyone: true },
					{
						id: "move",
						isMine: true,
						chatsOnly: false,
						status: workspaceId === "pending" ? "pending" : "ready",
						error: null,
						fromWorkspaceId: workspaceId,
						toWorkspaceId: workspaceId === "pending" ? null : "destination",
						toHostId: null,
						branch: null,
						chats: {
							total: 0,
							ready: 0,
							failed: 0,
							skipped: workspaceId === "skipped" ? 3 : 0,
						},
						createdAt: new Date(),
					},
				),
			);
			return (
				<StoryRouter>
					<div className="relative h-40 w-[700px] max-w-full">
						<Story />
					</div>
				</StoryRouter>
			);
		},
	],
} satisfies Meta<typeof WorkspaceMoveBanner>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Preparing: Story = { args: { workspaceId: "pending" } };
export const CodeOnly: Story = {};
export const SkippedChats: Story = {
	tags: ["screenshot"],
	args: { workspaceId: "skipped" },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText(
				"3 chats are still in the original workspace.",
			),
		).toBeVisible();
		await expect(
			within(canvasElement).getByRole("button", { name: "Open new workspace" }),
		).toBeVisible();
	},
};
