import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ContextType } from "react";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { expect, within } from "storybook/test";
import { WorkspaceLinkLabel } from "./WorkspaceLinkLabel";

const hostWorkspaces = {
	workspaces: [{ id: "ws-relay", name: "fix-relay-reconnect-loop" }],
	isReady: true,
} as unknown as NonNullable<ContextType<typeof HostWorkspacesContext>>;

const meta = {
	component: WorkspaceLinkLabel,
	decorators: [
		(Story) => (
			<HostWorkspacesContext.Provider value={hostWorkspaces}>
				<Story />
			</HostWorkspacesContext.Provider>
		),
	],
	args: { workspaceId: "ws-relay" },
} satisfies Meta<typeof WorkspaceLinkLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Known: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("fix-relay-reconnect-loop"),
		).toBeVisible();
	},
};

export const Unknown: Story = {
	args: { workspaceId: "ws-gone" },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Workspace")).toBeVisible();
	},
};
