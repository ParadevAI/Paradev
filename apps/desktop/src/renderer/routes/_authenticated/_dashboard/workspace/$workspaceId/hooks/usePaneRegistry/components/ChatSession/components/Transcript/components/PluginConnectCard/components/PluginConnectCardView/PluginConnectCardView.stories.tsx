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
	LONG_PERMISSIONS,
	MISSING_PERMISSION,
	NOT_CONNECTED,
	NOT_INSTALLED,
	PERMISSION_REFUSED,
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
		onOpenSettings: fn(),
	},
} satisfies Meta<typeof PluginConnectCardView>;

export default meta;
type Story = StoryObj<typeof meta>;

const card = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("section") ?? canvasElement;

export const NotConnected: Story = {
	play: async ({ args, canvasElement }) => {
		const connect = within(canvasElement).getByRole("button", {
			name: i18n._(msg({ message: "Connect" })),
		});
		await expectReachableByTab(connect, 3);
		await userEvent.keyboard("{Enter}");
		await expect(args.onConnect).toHaveBeenCalledOnce();
	},
};

export const NotInstalled: Story = {
	args: {
		request: NOT_INSTALLED,
		step: "install",
		onOpenSettings: undefined,
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Install" })),
			}),
		);
		await expect(args.onConnect).toHaveBeenCalledOnce();
	},
};

export const Installing: Story = {
	args: {
		request: NOT_INSTALLED,
		step: "install",
		phase: "waiting",
		onOpenSettings: undefined,
	},
	play: async ({ canvasElement }) => {
		const view = within(canvasElement);
		await expect(
			view.getByRole("button", {
				name: i18n._(msg({ message: "Installing" })),
			}),
		).toBeDisabled();
		await expect(
			view.queryByRole("button", {
				name: i18n._(msg({ message: "Reopen" })),
			}),
		).toBeNull();
	},
};

export const TurnedOff: Story = {
	args: { request: DISABLED, displayName: "Sentry", step: "turn_on" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Turn on" })),
			}),
		).toBeVisible();
	},
};

export const TurningOn: Story = {
	args: {
		request: DISABLED,
		displayName: "Sentry",
		step: "turn_on",
		phase: "waiting",
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", {
				name: i18n._(msg({ message: "Turning on" })),
			}),
		).toBeDisabled();
		await expect(
			canvas.queryByRole("button", {
				name: i18n._(msg({ message: "Reopen" })),
			}),
		).toBeNull();
	},
};

export const ExpiredAccounts: Story = {
	args: { request: EXPIRED_ACCOUNTS, displayName: "Gmail" },
};

export const SignInRejected: Story = {
	args: { request: REJECTED, displayName: "Slack" },
};

export const MissingPermission: Story = {
	args: { request: MISSING_PERMISSION, displayName: "Autumn" },
	play: async ({ args, canvasElement }) => {
		const view = within(canvasElement);
		await userEvent.click(
			view.getByRole("button", {
				name: i18n._(msg({ message: "Reconnect" })),
			}),
		);
		await expect(args.onConnect).toHaveBeenCalledOnce();
		await userEvent.click(
			view.getByRole("button", {
				name: i18n._(msg({ message: "Plugin settings" })),
			}),
		);
		await expect(args.onOpenSettings).toHaveBeenCalledOnce();
	},
};

export const MissingUnnamedPermission: Story = {
	args: {
		request: { ...MISSING_PERMISSION, scopes: [] },
		displayName: "Autumn",
	},
};

/** The user signed in again and the vendor gave the same access. */
export const PermissionRefused: Story = {
	args: { request: PERMISSION_REFUSED, displayName: "Autumn" },
	play: async ({ canvasElement }) => {
		await expect(card(canvasElement)).toHaveTextContent(
			/was not granted, or your role in Autumn/,
		);
	},
};

export const PermissionReconnected: Story = {
	args: {
		request: MISSING_PERMISSION,
		displayName: "Autumn",
		phase: "connected",
		canContinue: true,
	},
	play: async ({ args, canvasElement }) => {
		const button = within(canvasElement).getByRole("button", {
			name: i18n._(msg({ message: "Continue" })),
		});
		await expectReachableByTab(button, 3);
		await userEvent.keyboard("{Enter}");
		await expect(args.onContinue).toHaveBeenCalledOnce();
	},
};

export const NarrowPermissions: Story = {
	parameters: { paneWidth: 320 },
	args: { request: LONG_PERMISSIONS, displayName: "Gmail" },
	play: async ({ canvasElement }) =>
		expectSoundLayout(
			card(canvasElement),
			canvasElement.querySelector("[data-testid=pane]"),
		),
};

export const Waiting: Story = {
	args: { phase: "waiting" },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: i18n._(msg({ message: "Reopen" })),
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
