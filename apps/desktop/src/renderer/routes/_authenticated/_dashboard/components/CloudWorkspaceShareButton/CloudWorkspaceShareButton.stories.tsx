import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { useState } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { CloudWorkspaceShareButton } from "./CloudWorkspaceShareButton";

function WithOrganization({ children }: { children: ReactNode }) {
	const organizationId = useActiveOrganizationId();
	const utils = cloudTrpc.useUtils();
	useState(() =>
		utils.organization.list.setData(undefined, [
			{
				id: organizationId ?? "",
				name: "Paradev",
				slug: "paradev",
				logo: null,
				taskTracker: "superset",
			},
		]),
	);
	return children;
}

async function openShare({ canvasElement }: { canvasElement: HTMLElement }) {
	await userEvent.click(within(canvasElement).getByRole("button"));
	await waitFor(() =>
		expect(within(document.body).getByRole("dialog")).toBeVisible(),
	);
}

const meta = {
	component: CloudWorkspaceShareButton,
	decorators: [
		(Story) => (
			<WithOrganization>
				<div className="flex h-[420px] w-[640px] justify-end">
					<Story />
				</div>
			</WithOrganization>
		),
	],
	args: {
		workspaceId: "ws-1",
		owner: {
			userId: "satya",
			name: "Satya Patel",
			image: "https://github.com/github.png",
		},
		visibility: "org",
		canEdit: true,
		onSetVisibility: fn(async () => undefined),
	},
	play: async (context) => openShare(context),
} satisfies Meta<typeof CloudWorkspaceShareButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OwnerOrgWide: Story = {
	play: async (context) => {
		await openShare(context);
		await expect(
			within(document.body).getByText("Anyone in Paradev"),
		).toBeVisible();
	},
};

export const OwnerPrivate: Story = {
	args: { visibility: "just_me" },
};

export const SomeoneElses: Story = {
	args: {
		owner: { userId: "kiet", name: "Kiet Ho", image: null },
		canEdit: false,
	},
};
