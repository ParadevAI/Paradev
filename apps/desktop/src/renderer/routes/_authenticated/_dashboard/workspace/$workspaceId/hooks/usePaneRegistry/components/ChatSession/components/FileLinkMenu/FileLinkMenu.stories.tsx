import type { Meta, StoryObj } from "@storybook/react-vite";
import { Toaster } from "@superset/ui/sonner";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";
import {
	ChatPaneActionsProvider,
	type OpenLink,
} from "../../providers/ChatPaneActionsProvider";
import { expectInside, NARROW_PANE, paneOf } from "../../utils/chatStoryKit";
import { FileLinkMenu } from "./FileLinkMenu";

const openLink = fn<OpenLink>(() => true);

const withOpenLink = (Story: () => React.JSX.Element) => (
	<ChatPaneActionsProvider openLink={openLink}>
		<Story />
		<Toaster />
	</ChatPaneActionsProvider>
);

const LONG_PATH =
	"packages/host-service/src/terminal/session/reconnect/strategies/exponentialBackoffWithJitterAndCeiling.ts:128";

const meta = {
	component: FileLinkMenu,
	decorators: [paneOf(480)],
	args: {
		reference: "src/relay/reconnect.ts:12",
		children: (
			<code className="font-mono text-xs">src/relay/reconnect.ts:12</code>
		),
	},
} satisfies Meta<typeof FileLinkMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openMenu(canvasElement: HTMLElement) {
	await userEvent.pointer({
		keys: "[MouseRight]",
		target: within(canvasElement).getByText(/reconnect|docs\.|exponential/),
	});
	const menu = await within(document.body).findByRole("menu");
	await waitFor(() => expect(menu).toBeVisible());
	return within(menu);
}

export const WithoutWorkspace: Story = {};

export const Menu: Story = {
	decorators: [withOpenLink],
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(
			menu.queryByRole("menuitem", { name: /Open in Browser/ }),
		).toBeNull();
	},
};

export const OpenInTab: Story = {
	decorators: [withOpenLink],
	play: async ({ canvasElement }) => {
		openLink.mockClear();
		const menu = await openMenu(canvasElement);
		await userEvent.click(menu.getByRole("menuitem", { name: "Open in" }));
		await userEvent.click(
			await within(document.body).findByRole("menuitem", { name: "New Tab" }),
		);
		await expect(openLink).toHaveBeenCalledWith(
			"src/relay/reconnect.ts:12",
			expect.anything(),
			"newTab",
		);
	},
};

export const BareWebAddress: Story = {
	decorators: [withOpenLink],
	args: {
		reference: "docs.paradev.com/relay/backoff",
		children: (
			<code className="font-mono text-xs">docs.paradev.com/relay/backoff</code>
		),
	},
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(
			menu.getByRole("menuitem", { name: /Open in Browser/ }),
		).toBeVisible();
	},
};

export const PathCopied: Story = {
	decorators: [withOpenLink],
	play: async ({ canvasElement }) => {
		spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
		const menu = await openMenu(canvasElement);
		await userEvent.click(menu.getByRole("menuitem", { name: /Copy Path/ }));
		const toast = await within(document.body).findByText("Path copied");
		await waitFor(() => expect(toast).toBeVisible());
	},
};

export const CopyFails: Story = {
	decorators: [withOpenLink],
	play: async ({ canvasElement }) => {
		spyOn(navigator.clipboard, "writeText").mockRejectedValue(
			new DOMException("Write permission denied.", "NotAllowedError"),
		);
		spyOn(document, "execCommand").mockReturnValue(false);
		const menu = await openMenu(canvasElement);
		await userEvent.click(menu.getByRole("menuitem", { name: /Copy Path/ }));
		const toast = await within(document.body).findByText("Couldn't copy path");
		await waitFor(() => expect(toast).toBeVisible());
	},
};

export const LongPathNarrow: Story = {
	decorators: [withOpenLink, paneOf(NARROW_PANE)],
	args: {
		reference: LONG_PATH,
		children: (
			<code className="font-mono text-xs wrap-anywhere">{LONG_PATH}</code>
		),
	},
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		const box = menu
			.getByRole("menuitem", { name: /Copy Path/ })
			.closest('[role="menu"]');
		if (!box) throw new Error("no menu");
		await waitFor(() => expectInside(document.body, [box]));
	},
};
