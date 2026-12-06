import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { STORY_USER_ID } from "@/lib/storybook/fixtures";
import { storyRouter } from "@/lib/storybook/next-navigation";
import { webParameters } from "@/lib/storybook/story-context";
import { PAGE_ID, PAGE_SLUG, PAGE_TITLE } from "../../fixtures";
import { PageCommentsShell } from "../PageCommentsShell";
import {
	HEADER_TRPC,
	OWNED_PAGE,
	PAGE_VERSIONS,
	SHARED_PAGE,
	VIEWER_SHARING,
} from "./fixtures";
import { PageHeaderBar } from "./PageHeaderBar";

const PATHNAME = `/page/${PAGE_SLUG}`;

const meta = {
	title: "Pages/Header bar",
	component: PageHeaderBar,
	args: {
		page: OWNED_PAGE,
		versions: PAGE_VERSIONS,
		currentUserId: STORY_USER_ID,
		slug: PAGE_SLUG,
		watching: false,
		watchAgentId: null,
		previewVersion: null,
		canComment: true,
	},
	parameters: webParameters({ pathname: PATHNAME, trpc: HEADER_TRPC }),
	decorators: [
		(Story) => (
			<PageCommentsShell
				pageId={PAGE_ID}
				version={4}
				user={{ id: STORY_USER_ID, name: "You", image: null }}
			>
				<div className="flex flex-col">
					<Story />
				</div>
			</PageCommentsShell>
		),
	],
} satisfies Meta<typeof PageHeaderBar>;

export default meta;
type Story = StoryObj<typeof meta>;

const viewerParameters = webParameters({
	pathname: PATHNAME,
	trpc: { ...HEADER_TRPC, "page.sharing.get": VIEWER_SHARING },
});

const openTitleMenu = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: PAGE_TITLE }),
	);
	const menu = await within(document.body).findByRole("menu");
	await waitFor(() => expect(menu).toBeVisible());
	return within(menu);
};

const openShare = async (canvasElement: HTMLElement, name = "Share page") => {
	await userEvent.click(within(canvasElement).getByRole("button", { name }));
	const body = within(document.body);
	const heading = await body.findByText("People with access");
	await waitFor(() => expect(heading).toBeVisible());
	return body;
};

export const Owner: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: PAGE_TITLE }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: /^Comment on this page/ }),
		).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "Open in Paradev" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Share page" }),
		).toBeVisible();
	},
};

export const Viewer: Story = {
	args: { page: SHARED_PAGE },
	parameters: viewerParameters,
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Daniel Okafor"),
		).toBeVisible();
	},
};

export const ViewOnly: Story = {
	args: { page: SHARED_PAGE, canComment: false },
	parameters: viewerParameters,
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button", {
				name: /^Comment on this page/,
			}),
		).toBeNull();
	},
};

export const AgentWatching: Story = {
	args: { watching: true, watchAgentId: "claude-review" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("claude-review is watching"),
		).toBeVisible();
	},
};

export const PreviewingOldVersion: Story = {
	args: { previewVersion: 2 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("You are viewing version 2, read-only"),
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: "Back to current" }),
		);
		await expect(storyRouter.push).toHaveBeenCalledWith(PATHNAME);
	},
};

export const TitleMenu: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openTitleMenu(canvasElement);
		await expect(menu.getByText("Page by you", { exact: false })).toBeVisible();
		await expect(menu.getByRole("menuitem", { name: "Rename" })).toBeVisible();
		await expect(
			menu.getByRole("menuitem", { name: "Delete page" }),
		).toBeVisible();
	},
};

export const TitleMenuAsViewer: Story = {
	args: { page: SHARED_PAGE },
	parameters: viewerParameters,
	play: async ({ canvasElement }) => {
		const menu = await openTitleMenu(canvasElement);
		await expect(menu.getByRole("menuitem", { name: "Share" })).toBeVisible();
		await expect(menu.queryByRole("menuitem", { name: "Rename" })).toBeNull();
		await expect(
			menu.queryByRole("menuitem", { name: "Delete page" }),
		).toBeNull();
	},
};

export const SharePopover: Story = {
	play: async ({ canvasElement }) => {
		const body = await openShare(canvasElement);
		await expect(body.getByText("Priya Natarajan")).toBeVisible();
		await expect(body.getByText("lena@contoso.com")).toBeVisible();
	},
};

export const SharePopoverNarrow: Story = {
	globals: { viewport: { value: "mobile1", isRotated: false } },
	play: async ({ canvasElement }) => {
		const body = await openShare(canvasElement);
		const popover = body.getByRole("dialog");
		const { left, right } = popover.getBoundingClientRect();
		await expect(left).toBeGreaterThanOrEqual(0);
		await expect(right).toBeLessThanOrEqual(window.innerWidth);
	},
};

export const SharePopoverAsViewer: Story = {
	args: { page: SHARED_PAGE },
	parameters: viewerParameters,
	play: async ({ canvasElement }) => {
		const body = await openShare(canvasElement);
		await expect(
			body.getByText("Only the owner can change this"),
		).toBeVisible();
	},
};

export const DeleteDialog: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openTitleMenu(canvasElement);
		await userEvent.click(menu.getByRole("menuitem", { name: "Delete page" }));
		const dialog = await within(document.body).findByRole("alertdialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(
			within(dialog).getByText(`Delete “${PAGE_TITLE}”?`),
		).toBeVisible();
	},
};
