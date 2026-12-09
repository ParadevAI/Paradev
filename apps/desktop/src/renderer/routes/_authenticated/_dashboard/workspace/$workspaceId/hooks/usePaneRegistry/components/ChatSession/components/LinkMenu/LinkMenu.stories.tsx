import type { Meta, StoryObj } from "@storybook/react-vite";
import { Toaster } from "@superset/ui/sonner";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";
import {
	ChatPaneActionsProvider,
	type OpenLink,
} from "../../providers/ChatPaneActionsProvider";
import { expectInside, NARROW_PANE, paneOf } from "../../utils/chatStoryKit";
import { LinkMenu } from "./LinkMenu";

const openLink = fn<OpenLink>(() => true);

const withOpenLink = (Story: () => React.JSX.Element) => (
	<ChatPaneActionsProvider openLink={openLink}>
		<Story />
	</ChatPaneActionsProvider>
);

const LONG_URL = `https://docs.paradev.com/relay/backoff/${"exponential-backoff-with-jitter-".repeat(4)}ceiling?tab=desktop`;

const meta = {
	component: LinkMenu,
	decorators: [
		(Story) => (
			<>
				<Story />
				<Toaster />
			</>
		),
		paneOf(480),
	],
	args: {
		href: "https://docs.paradev.com/relay/backoff",
		children: (
			<a className="text-link underline" href="#backoff">
				backoff notes
			</a>
		),
	},
} satisfies Meta<typeof LinkMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openMenu(canvasElement: HTMLElement) {
	await userEvent.pointer({
		keys: "[MouseRight]",
		target: within(canvasElement).getByRole("link"),
	});
	const menu = await within(document.body).findByRole("menu");
	await waitFor(() => expect(menu).toBeVisible());
	return within(menu);
}

export const CopyOnly: Story = {
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(
			menu.queryByRole("menuitem", { name: /Open in Browser/ }),
		).toBeNull();
	},
};

export const OpenInBrowser: Story = {
	decorators: [withOpenLink],
	play: async ({ args, canvasElement }) => {
		openLink.mockClear();
		const menu = await openMenu(canvasElement);
		await userEvent.click(
			menu.getByRole("menuitem", { name: /Open in Browser/ }),
		);
		await expect(openLink).toHaveBeenCalledWith(
			args.href,
			expect.anything(),
			"external",
		);
	},
};

export const NotAWebLink: Story = {
	decorators: [withOpenLink],
	args: { href: "mailto:support@example.com" },
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(
			menu.queryByRole("menuitem", { name: /Open in Browser/ }),
		).toBeNull();
	},
};

export const LinkCopied: Story = {
	play: async ({ canvasElement }) => {
		spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
		const menu = await openMenu(canvasElement);
		await userEvent.click(menu.getByRole("menuitem", { name: /Copy Link/ }));
		const toast = await within(document.body).findByText("Link copied");
		await waitFor(() => expect(toast).toBeVisible());
	},
};

export const CopyFails: Story = {
	play: async ({ canvasElement }) => {
		spyOn(navigator.clipboard, "writeText").mockRejectedValue(
			new DOMException("Write permission denied.", "NotAllowedError"),
		);
		spyOn(document, "execCommand").mockReturnValue(false);
		const menu = await openMenu(canvasElement);
		await userEvent.click(menu.getByRole("menuitem", { name: /Copy Link/ }));
		const toast = await within(document.body).findByText("Couldn't copy link");
		await waitFor(() => expect(toast).toBeVisible());
	},
};

export const LongUrlNarrow: Story = {
	decorators: [withOpenLink, paneOf(NARROW_PANE)],
	args: {
		href: LONG_URL,
		children: (
			<a className="text-link underline wrap-anywhere" href="#backoff">
				{LONG_URL}
			</a>
		),
	},
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		const box = menu
			.getByRole("menuitem", { name: /Copy Link/ })
			.closest('[role="menu"]');
		if (!box) throw new Error("no menu");
		await waitFor(() => expectInside(document.body, [box]));
	},
};
