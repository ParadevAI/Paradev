import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { formatDateTime } from "@superset/i18n/format";
import {
	expect,
	fireEvent,
	fn,
	userEvent,
	waitFor,
	within,
} from "storybook/test";
import { DashboardSidebarGithubNotice } from "./DashboardSidebarGithubNotice";
import { UNREACHABLE } from "./fixtures";

const startDrag = fn();

const meta = {
	component: DashboardSidebarGithubNotice,
	decorators: [
		(Story, { args }) => (
			<div
				role="toolbar"
				onMouseDown={startDrag}
				onTouchStart={startDrag}
				className={
					args.placement === "rail"
						? "w-12 bg-sidebar py-2"
						: "w-64 bg-sidebar py-2"
				}
			>
				<Story />
			</div>
		),
	],
	args: { status: UNREACHABLE, placement: "projects" },
} satisfies Meta<typeof DashboardSidebarGithubNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openDetails(canvasElement: HTMLElement) {
	await userEvent.click(within(canvasElement).getByRole("button"));
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return dialog;
}

export const UpdatesPaused: Story = {};

export const LocalTimeout: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDetails(canvasElement);
		await expect(dialog).toHaveTextContent(
			i18n._(msg({ message: "This machine" })),
		);
		await expect(dialog).not.toHaveTextContent(UNREACHABLE.hostName);
		const detail = within(dialog).getByText(UNREACHABLE.detail);
		startDrag.mockClear();
		fireEvent.mouseDown(detail);
		fireEvent.touchStart(detail);
		await expect(startDrag).not.toHaveBeenCalled();
	},
};

const resetAt = Date.parse("2026-12-28T04:00:05Z");

export const RemoteRateLimit: Story = {
	args: {
		status: {
			machineId: "build-01",
			hostName: "Build server",
			isLocalHost: false,
			reason: "rate-limited",
			since: UNREACHABLE.since,
			until: resetAt,
		},
	},
	play: async ({ canvasElement }) => {
		const dialog = await openDetails(canvasElement);
		const until = formatDateTime(resetAt, { timeStyle: "short" });
		await expect(dialog).toHaveTextContent(
			i18n._(msg({ message: `Resets at ${until}` })).replace(/\s+/g, " "),
		);
	},
};

export const SignInNeeded: Story = {
	args: {
		placement: "row",
		status: {
			machineId: "studio-mac",
			isLocalHost: true,
			hostName: null,
			reason: "auth",
			since: UNREACHABLE.since,
			until: UNREACHABLE.until,
			detail: "HTTP 401: Bad credentials",
		},
	},
	play: async ({ canvasElement }) => {
		const dialog = await openDetails(canvasElement);
		await expect(dialog).toHaveTextContent("gh auth login");
	},
};

export const Collapsed: Story = { args: { placement: "rail" } };

export const CollapsedKeyboardDetails: Story = {
	args: {
		placement: "rail",
		status: {
			...UNREACHABLE,
			isLocalHost: false,
			hostName: "release-engineering-build-runner-us-east-1-production",
			detail: "getaddrinfo ENOTFOUND github-enterprise.internal.example.com",
		},
	},
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button");
		await expect(trigger).toHaveAccessibleName(
			i18n._(msg({ message: "PR updates paused" })),
		);
		trigger.focus();
		await userEvent.keyboard("{Enter}");
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
	},
};
