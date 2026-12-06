import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowLeft } from "lucide-react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "../../../ui/button";
import {
	INES,
	PAGE,
	PAGE_SHARING,
	PAGE_VERSIONS,
	PRIYA,
	STORY_NOW,
} from "../../fixtures";
import { CommentModeButton } from "../CommentModeToggle";
import { PageHeader } from "./PageHeader";

const meta = {
	title: "Page comments/Header",
	component: PageHeader,
	decorators: [
		(Story) => (
			<div className="flex min-h-screen flex-col bg-background text-foreground">
				<Story />
			</div>
		),
	],
	args: {
		page: PAGE,
		versions: PAGE_VERSIONS,
		currentUserId: PRIYA.id,
		now: new Date(STORY_NOW),
		onSetVisibility: fn(async () => {}),
		onSetSharedVersion: fn(async () => {}),
		onDelete: fn(async () => {}),
		onDuplicate: fn(async () => {}),
		onRename: fn(async () => {}),
		onRefresh: fn(),
		onPreviewVersion: fn(),
		sharing: {
			...PAGE_SHARING,
			onUpgrade: fn(),
			onAdd: fn(async () => {}),
			onRemove: fn(async () => {}),
			onSetRole: fn(async () => {}),
			onSetOrganizationRole: fn(async () => {}),
			onResendInvite: fn(async () => {}),
		},
	},
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

const openTitleMenu = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: PAGE.title }),
	);
	return within(await within(document.body).findByRole("menu"));
};

const openShare = async (canvasElement: HTMLElement, name = "Share page") => {
	await userEvent.click(within(canvasElement).getByRole("button", { name }));
	const body = within(document.body);
	const heading = await body.findByText("People with access");
	await waitFor(() => expect(heading).toBeVisible());
	return body;
};

export const Owner: Story = {};

/** Someone else's page: the owner's name sits beside the title. */
export const Viewer: Story = { args: { currentUserId: INES.id } };

export const LongTitle: Story = {
	args: {
		page: {
			...PAGE,
			title:
				"Onboarding funnel review for the week of November 9, with the repository step broken out by plan tier and by identity provider",
		},
	},
};

/** An older version is on screen, so a banner says it is read-only. */
export const PreviewingVersion: Story = { args: { previewVersion: 2 } };

export const Refreshing: Story = { args: { refreshing: true } };

/** As a host fills the slots: a back button before the title, comment mode before refresh. */
export const WithSlots: Story = {
	args: {
		leading: (
			<Button size="icon-xs" variant="ghost" aria-label="Back to pages">
				<ArrowLeft className="size-3.5" />
			</Button>
		),
		trailing: (
			<CommentModeButton enabled={false} openCount={5} onToggle={fn()} />
		),
	},
};

export const TitleMenu: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openTitleMenu(canvasElement);
		await waitFor(() =>
			expect(menu.getByRole("menuitem", { name: "Rename" })).toBeVisible(),
		);
		await expect(
			menu.getByRole("menuitem", { name: "Delete page" }),
		).toBeVisible();
	},
};

/** A viewer's menu has no Rename and no Delete. */
export const TitleMenuAsViewer: Story = {
	args: { currentUserId: INES.id },
	play: async ({ canvasElement }) => {
		const menu = await openTitleMenu(canvasElement);
		await waitFor(() =>
			expect(menu.getByRole("menuitem", { name: "Share" })).toBeVisible(),
		);
		await expect(menu.queryByRole("menuitem", { name: "Rename" })).toBeNull();
		await expect(
			menu.queryByRole("menuitem", { name: "Delete page" }),
		).toBeNull();
	},
};

export const VersionHistory: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openTitleMenu(canvasElement);
		await userEvent.click(
			await menu.findByRole("menuitem", { name: /Version history/ }),
		);
		const entry = await within(document.body).findByText(
			"Before the checklist numbers",
		);
		await waitFor(() => expect(entry).toBeVisible());
		await expect(
			within(document.body).getByText(/Version 4 · yesterday/),
		).toBeVisible();
	},
};

export const SharePopover: Story = {
	play: async ({ canvasElement }) => {
		await openShare(canvasElement);
	},
};

/** A public page pinned to an earlier version: readers stay on it until the owner moves them. */
export const SharePublicPinned: Story = {
	args: { page: { ...PAGE, visibility: "everyone", sharedVersion: 3 } },
	play: async ({ canvasElement }) => {
		const body = await openShare(canvasElement, "Share page (public)");
		await expect(
			body.getByText("Everyone stays on v3 until you change this"),
		).toBeVisible();
	},
};

/** A viewer sees who has access and can copy the link, and can change nothing. */
export const SharePopoverAsViewer: Story = {
	args: { currentUserId: INES.id },
	play: async ({ canvasElement }) => {
		const body = await openShare(canvasElement);
		await expect(
			body.getByText("Only the owner can change this"),
		).toBeVisible();
	},
};
