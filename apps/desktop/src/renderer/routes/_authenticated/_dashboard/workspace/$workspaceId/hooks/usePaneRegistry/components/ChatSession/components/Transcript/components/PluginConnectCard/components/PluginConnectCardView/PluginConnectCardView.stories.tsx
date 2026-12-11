import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	DISABLED,
	EXPIRED_ACCOUNTS,
	LONG_LABELS,
	NOT_CONNECTED,
	NOT_INSTALLED,
	REJECTED,
} from "./fixtures";
import { PluginConnectCardView } from "./PluginConnectCardView";

const meta = {
	component: PluginConnectCardView,
	decorators: [
		(Story, { parameters }) => (
			<div data-testid="pane" style={{ width: parameters.paneWidth ?? 640 }}>
				<Story />
			</div>
		),
	],
	args: {
		request: NOT_CONNECTED,
		displayName: "Linear",
		phase: "needed",
		step: "connect",
		canContinue: false,
		onConnect: fn(),
		onContinue: fn(),
	},
} satisfies Meta<typeof PluginConnectCardView>;

export default meta;
type Story = StoryObj<typeof meta>;

const card = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("section") ?? canvasElement;

export const NotConnected: Story = {
	play: async ({ args, canvasElement }) => {
		const connect = within(canvasElement).getByRole("button", {
			name: i18n._(msg({ message: "Connect Linear" })),
		});
		await expectReachableByTab(connect, 2);
		await userEvent.keyboard("{Enter}");
		await expect(args.onConnect).toHaveBeenCalledOnce();
	},
};

export const NotInstalled: Story = {
	args: { request: NOT_INSTALLED, step: "install" },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Install and connect" })),
			}),
		);
		await expect(args.onConnect).toHaveBeenCalledOnce();
	},
};

export const Installing: Story = {
	args: { request: NOT_INSTALLED, step: "install", phase: "waiting" },
	play: async ({ canvasElement }) => {
		const view = within(canvasElement);
		await expect(
			view.getByRole("button", {
				name: i18n._(msg({ message: "Installing" })),
			}),
		).toBeDisabled();
		await expect(
			view.queryByRole("button", {
				name: i18n._(msg({ message: "Open again" })),
			}),
		).toBeNull();
	},
};

export const TurnedOff: Story = {
	args: { request: DISABLED, displayName: "Sentry", step: "turn_on" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Turn on Sentry" })),
			}),
		).toBeVisible();
	},
};

export const ExpiredAccounts: Story = {
	args: { request: EXPIRED_ACCOUNTS, displayName: "Gmail" },
};

export const SignInRejected: Story = {
	args: { request: REJECTED, displayName: "Slack" },
};

export const Waiting: Story = {
	args: { phase: "waiting" },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Open again" })),
			}),
		);
		await expect(args.onConnect).toHaveBeenCalledOnce();
	},
};

export const Connected: Story = {
	args: { phase: "connected", canContinue: true },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Continue" })),
			}),
		);
		await expect(args.onContinue).toHaveBeenCalledOnce();
	},
};

/** Connected elsewhere, or while the agent is busy: nothing to continue. */
export const ConnectedEarlier: Story = {
	args: { phase: "connected", canContinue: false },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("button")).toBeNull();
	},
};

export const Continued: Story = {
	args: { phase: "continued" },
};

export const LongLabels: Story = {
	args: { request: LONG_LABELS, displayName: "Gmail" },
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: { request: EXPIRED_ACCOUNTS, displayName: "Gmail" },
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};
