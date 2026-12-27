import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { IntegrationErrorHandler } from "./IntegrationErrorHandler";

const GITHUB_MESSAGES = {
	installation_cancelled: "GitHub App installation was cancelled.",
	missing_params: "Invalid installation response. Please try again.",
	invalid_state: "Invalid state parameter. Please try again.",
	installation_fetch_failed:
		"Failed to fetch installation details. Please try again.",
	save_failed: "Failed to save installation. Please try again.",
	already_connected:
		"This GitHub installation is already connected to another Paradev organization. Disconnect it there, or uninstall the Paradev GitHub App, then try again.",
	admin_required:
		"Only organization owners and admins can connect GitHub accounts. Ask one of them to connect it.",
	unauthorized: "You are not authorized to perform this action.",
	unexpected: "Something went wrong. Please try again.",
};

const SLACK_MESSAGES = {
	oauth_denied: "Authorization was denied. Please try again.",
	missing_params: "Invalid OAuth response. Please try again.",
	invalid_state: "Invalid state parameter. Please try again.",
	token_exchange_failed: "Failed to connect to Slack. Please try again.",
	slack_api_error: "Slack API error occurred. Please try again.",
	unauthorized: "You are not authorized to perform this action.",
	workspace_already_linked: {
		param: "owner",
		withParam:
			"This Slack workspace is already connected by {owner}. Ask them to disconnect first.",
		withoutParam:
			"This Slack workspace is already connected by another Paradev organization.",
	},
};

function GitHubHandler() {
	return (
		<IntegrationErrorHandler
			provider="github"
			messages={GITHUB_MESSAGES}
			warnings={{
				sync_queue_failed:
					"GitHub connected, but initial sync failed to start. Please try reconnecting.",
			}}
			successes={{ github_installed: "GitHub App installed successfully!" }}
		/>
	);
}

function SlackHandler() {
	return <IntegrationErrorHandler provider="slack" messages={SLACK_MESSAGES} />;
}

const meta = {
	title: "Integrations/Callback toast",
	component: GitHubHandler,
	beforeEach: () => {
		const href = window.location.href;
		return () => window.history.replaceState(null, "", href);
	},
} satisfies Meta<typeof GitHubHandler>;

export default meta;
type Story = StoryObj<typeof meta>;

async function expectToast(text: string | RegExp) {
	await waitFor(() =>
		expect(within(document.body).getByText(text)).toBeVisible(),
	);
}

export const Installed: Story = {
	parameters: webParameters({
		searchParams: { success: "github_installed" },
	}),
	play: async () => {
		await expectToast("GitHub App installed successfully!");
	},
};

export const SyncWarning: Story = {
	parameters: webParameters({
		searchParams: { warning: "sync_queue_failed" },
	}),
	play: async () => {
		await expectToast(/initial sync failed to start/);
	},
};

export const AdminRequired: Story = {
	parameters: webParameters({ searchParams: { error: "admin_required" } }),
	play: async () => {
		await expectToast(/Only organization owners and admins/);
	},
};

export const UnknownError: Story = {
	parameters: webParameters({ searchParams: { error: "rate_limited" } }),
	play: async () => {
		await expectToast("Something went wrong.");
	},
};

export const AlreadyLinkedByOwner: Story = {
	render: () => <SlackHandler />,
	parameters: webParameters({
		searchParams: {
			error: "workspace_already_linked",
			owner: "Jordan Alvarez",
		},
	}),
	play: async () => {
		await expectToast(
			"This Slack workspace is already connected by Jordan Alvarez. Ask them to disconnect first.",
		);
	},
};

export const AlreadyLinkedNoOwner: Story = {
	render: () => <SlackHandler />,
	parameters: webParameters({
		searchParams: { error: "workspace_already_linked" },
	}),
	play: async () => {
		await expectToast(
			"This Slack workspace is already connected by another Paradev organization.",
		);
	},
};
