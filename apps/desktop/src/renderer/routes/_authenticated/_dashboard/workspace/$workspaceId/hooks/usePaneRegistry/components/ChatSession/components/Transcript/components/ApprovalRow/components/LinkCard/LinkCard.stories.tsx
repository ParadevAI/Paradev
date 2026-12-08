import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectBreaksAtSeparators,
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { approval, LONG_TITLE } from "../../fixtures";
import { LinkCard } from "./LinkCard";

const URL = "https://example.com/oauth/authorize?client=paradev&scope=read";
const LONG_URL = `https://example.com/oauth/authorize?client_id=paradev-desktop-0123456789abcdef&redirect_uri=paradev%3A%2F%2Fplugins%2Fcallback&scope=read%3Aissues%20write%3Aissues%20read%3Aprojects&state=${"a1b2c3d4e5".repeat(12)}`;

const meta = {
	component: LinkCard,
	decorators: [
		(Story, { parameters }) => (
			<div data-testid="pane" style={{ width: parameters.paneWidth ?? 640 }}>
				<Story />
			</div>
		),
	],
	args: {
		afterTarget: false,
		item: approval({ title: "Sign in to finish connecting the plugin" }),
		onRespond: fn(),
		url: URL,
	},
} satisfies Meta<typeof LinkCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const card = (canvasElement: HTMLElement) =>
	canvasElement.querySelector(".rounded-xl") ?? canvasElement;

export const Pending: Story = {
	play: async ({ args, canvasElement }) => {
		const decline = within(canvasElement).getByRole("button", {
			name: i18n._(msg({ message: "Decline" })),
		});
		await expectReachableByTab(decline, 4);
		await userEvent.keyboard("{Enter}");
		await expect(args.onRespond).toHaveBeenCalledWith("approval-1", {
			type: "decline",
		});
	},
};

export const PendingNotAWebLink: Story = {
	args: { url: "file:///etc/hosts" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Open link" })),
			}),
		).toBeDisabled();
	},
};

export const Opened: Story = {
	args: {
		item: approval({
			title: "Sign in to finish connecting the plugin",
			status: "answered",
			decision: { type: "accept" },
		}),
	},
};

export const Declined: Story = {
	args: {
		item: approval({
			title: "Sign in to finish connecting the plugin",
			status: "answered",
			decision: { type: "decline" },
		}),
	},
};

export const Canceled: Story = {
	args: {
		item: approval({
			title: "Sign in to finish connecting the plugin",
			status: "answered",
			decision: { type: "cancel" },
		}),
	},
};

export const OpenedAfterTarget: Story = {
	args: {
		afterTarget: true,
		item: approval({ status: "answered", decision: { type: "accept" } }),
	},
};

export const Expired: Story = {
	args: {
		item: approval({
			title: "Sign in to finish connecting the plugin",
			status: "stale",
		}),
	},
};

export const LongUrlAndTitle: Story = {
	args: { item: approval({ title: LONG_TITLE }), url: LONG_URL },
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

/** An unbroken title wraps inside the card. */
export const UnbrokenTitle: Story = {
	args: { item: approval({ title: `${URL}${"/segment".repeat(12)}` }) },
	play: async ({ canvasElement }) => {
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		);
		expectBreaksAtSeparators(card(canvasElement).querySelector("p") as Element);
	},
};

export const LongTitleAnswered: Story = {
	args: {
		item: approval({
			title: LONG_TITLE,
			status: "answered",
			decision: { type: "decline" },
		}),
	},
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: { item: approval({ title: LONG_TITLE }), url: LONG_URL },
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};
