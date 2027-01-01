import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	checksFailedCloudWorkspace,
	checksRunningWorkspace,
	idleWorkspace,
	NOW,
} from "../../fixtures";
import { boardStoryFrame } from "../../storybook/boardStoryFrame";
import { WorkspacesBoardCard } from "./WorkspacesBoardCard";

const meta = {
	component: WorkspacesBoardCard,
	args: { workspace: idleWorkspace, showProject: true },
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<div className="h-[300px] w-[264px]">
				<Story />
			</div>
		),
		boardStoryFrame,
	],
} satisfies Meta<typeof WorkspacesBoardCard>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openMenu(canvasElement: HTMLElement) {
	const card = within(canvasElement).getByRole("button");
	const { left, top, width, height } = card.getBoundingClientRect();
	await userEvent.pointer({
		keys: "[MouseRight]",
		target: card,
		coords: { clientX: left + width / 2, clientY: top + height / 2 },
	});
	const body = within(document.body);
	await waitFor(() => expect(body.getByRole("menu")).toBeVisible());
	return body;
}

export const Menu: Story = {
	play: async ({ canvasElement }) => {
		const body = await openMenu(canvasElement);
		await expect(
			body.getByRole("menuitem", { name: "Show on Sidebar" }),
		).toBeVisible();
	},
};

export const MenuInSidebar: Story = {
	args: { workspace: checksRunningWorkspace },
	play: async ({ canvasElement }) => {
		const body = await openMenu(canvasElement);
		await expect(
			body.getByRole("menuitem", { name: "Hide from Sidebar" }),
		).toBeVisible();
	},
};

export const MenuOnOwnAsleepCloudWorkspace: Story = {
	args: {
		workspace: {
			...checksFailedCloudWorkspace,
			createdByUserId: "kiet",
			createdByName: "Kiet Ho",
			isCreatedByCurrentUser: true,
			isInSidebar: true,
		},
	},
	play: async ({ canvasElement }) => {
		const body = await openMenu(canvasElement);
		await expect(
			body.getByRole("menuitem", { name: "Save as environment" }),
		).toBeVisible();
		await expect(
			body.queryByRole("menuitem", { name: "Hide from Sidebar" }),
		).toBeNull();
		await expect(body.getByRole("menuitem", { name: "Archive" })).toBeVisible();
		await expect(body.getAllByRole("separator")).toHaveLength(1);
	},
};

export const MenuOnTeammateCloudWorkspace: Story = {
	args: { workspace: { ...checksFailedCloudWorkspace, isInSidebar: true } },
	play: async ({ canvasElement }) => {
		const body = await openMenu(canvasElement);
		await expect(
			body.getByRole("menuitem", { name: "Hide from Sidebar" }),
		).toBeVisible();
		await expect(body.queryByRole("menuitem", { name: "Archive" })).toBeNull();
		await expect(body.getAllByRole("separator")).toHaveLength(1);
	},
};
