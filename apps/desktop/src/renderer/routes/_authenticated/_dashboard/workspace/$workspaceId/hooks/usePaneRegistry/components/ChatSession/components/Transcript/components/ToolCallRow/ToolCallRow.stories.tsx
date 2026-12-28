import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { TranscriptHarnessProvider } from "../../providers/TranscriptHarnessProvider";
import { TranscriptPluginsProvider } from "../../providers/TranscriptPluginsProvider";
import {
	adminDisabled,
	freezeNow,
	reconnectApp,
	TOOLS,
	unlinkedAccount,
} from "./fixtures";
import {
	expectEllipsisWhereCut,
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "./storyChecks";
import { ToolCallRow } from "./ToolCallRow";

const meta = {
	component: ToolCallRow,
	decorators: [paneDecorator],
	beforeEach: () => freezeNow(),
	args: { item: TOOLS.edited },
} satisfies Meta<typeof ToolCallRow>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openRow(canvasElement: HTMLElement, name: string | RegExp) {
	const canvas = within(canvasElement);
	await userEvent.click(canvas.getByRole("button", { name }));
	await waitFor(() =>
		expect(
			canvas.getAllByRole("button", { name })[0]?.getAttribute("aria-expanded"),
		).toBe("true"),
	);
}

export const Edited: Story = {};

export const Editing: Story = { args: { item: TOOLS.editing } };

export const Created: Story = { args: { item: TOOLS.created } };

export const Deleted: Story = { args: { item: TOOLS.deleted } };

export const EditFailed: Story = { args: { item: TOOLS.editFailed } };

export const EditDenied: Story = { args: { item: TOOLS.editDeclined } };

export const EditStopped: Story = { args: { item: TOOLS.editCanceled } };

export const EditOpen: Story = {
	play: async ({ canvasElement }) => openRow(canvasElement, /^Edited/),
};

export const Command: Story = { args: { item: TOOLS.command } };

export const CommandOpen: Story = {
	args: { item: TOOLS.command },
	play: async ({ canvasElement }) =>
		openRow(canvasElement, "bun test packages/billing"),
};

export const CommandFailedOpen: Story = {
	args: { item: TOOLS.commandFailed },
	play: async ({ canvasElement }) =>
		openRow(canvasElement, "bun run typecheck"),
};

export const CommandRunningOpen: Story = {
	args: { item: TOOLS.commandRunning },
	play: async ({ canvasElement }) => openRow(canvasElement, /^Running/),
};

export const ShellRead: Story = { args: { item: TOOLS.read } };

export const ShellReadOpen: Story = {
	args: { item: TOOLS.read },
	play: async ({ canvasElement }) => openRow(canvasElement, /total\.ts/),
};

export const ShellSearch: Story = { args: { item: TOOLS.search } };

export const ShellListRunning: Story = { args: { item: TOOLS.list } };

export const FetchOpen: Story = {
	args: { item: TOOLS.fetch },
	play: async ({ canvasElement }) => openRow(canvasElement, /^Fetch/),
};

export const NoBody: Story = {
	args: { item: TOOLS.noBody },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Read README.md" }),
		).toBeDisabled();
	},
};

const withLinear: Decorator = (Story) => (
	<TranscriptPluginsProvider
		value={[{ name: "linear", displayName: "Linear", description: "" }]}
	>
		<Story />
	</TranscriptPluginsProvider>
);

export const PluginTool: Story = {
	args: { item: TOOLS.plugin },
	decorators: [withLinear],
};

export const CodexAppFailed: Story = {
	args: { item: TOOLS.codexAppFailed },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("list_available_accounts_or_orgs"),
		).toBeVisible();
		await openRow(canvasElement, TOOLS.codexAppFailed.title);
		await expect(
			await canvas.findByText("Could not load Stripe accounts."),
		).toBeVisible();
	},
};

export const ReconnectApp: Story = {
	parameters: { paneWidth: NARROW_PANE },
	args: { item: reconnectApp },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const link = canvas.getByRole("link", { name: "Reconnect in ChatGPT" });
		await expect(link).toHaveAttribute(
			"href",
			"https://chatgpt.com/plugins/plugin_asdk_app_00000000000000000000000000000000",
		);
		await openRow(canvasElement, TOOLS.codexAppFailed.title);
		await expect(link).toBeVisible();
		await expectLaidOut(canvasElement);
	},
};

export const AdminDisabled: Story = {
	parameters: { paneWidth: NARROW_PANE },
	args: { item: adminDisabled },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/Your admin disabled this app/),
		).toBeVisible();
		await expect(canvas.queryByRole("link")).toBeNull();
		await openRow(canvasElement, adminDisabled.title);
		await expect(
			canvas.getByText("Could not load Stripe accounts."),
		).toBeVisible();
		await expectLaidOut(canvasElement);
	},
};

export const EnvironmentBlocked: Story = {
	decorators: [
		(Story) => (
			<TranscriptPluginsProvider
				environmentConfig={"[mcp]\nenabled = false"}
				value={[{ name: "linear", displayName: "Linear", description: "" }]}
			>
				<Story />
			</TranscriptPluginsProvider>
		),
	],
	args: {
		item: {
			...TOOLS.plugin,
			status: "failed",
			content: [
				{
					type: "text",
					text: JSON.stringify({ error: { code: "PLUGIN_NOT_ALLOWED" } }),
				},
			],
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/This environment blocks this plugin/),
		).toBeVisible();
		await expect(canvas.queryByRole("link")).toBeNull();
	},
};

export const DifferentMarketplace: Story = {
	decorators: [
		(Story) => (
			<TranscriptPluginsProvider
				environmentConfig={'[mcp]\nallow = ["linear@superset"]'}
				value={[
					{
						name: "linear",
						marketplace: "organization-demo",
						displayName: "Linear",
						description: "",
					},
				]}
			>
				<Story />
			</TranscriptPluginsProvider>
		),
	],
	args: {
		item: {
			...TOOLS.plugin,
			status: "failed",
			rawOutput: {
				_meta: { "sh.superset/error": { source: "auth", code: "needs_auth" } },
			},
		},
	},
	play: EnvironmentBlocked.play,
};

export const UnavailablePolicy: Story = {
	decorators: [
		(Story) => (
			<TranscriptPluginsProvider value={[]} access="pending">
				<Story />
			</TranscriptPluginsProvider>
		),
	],
	args: { item: reconnectApp },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("link")).toBeNull();
		await expect(canvas.queryByRole("region")).toBeNull();
		await expect(canvas.getByRole("button")).toBeEnabled();
	},
};

export const SharedWorkspaceReconnect: Story = {
	decorators: [
		(Story) => (
			<TranscriptPluginsProvider value={[]} access="owner">
				<Story />
			</TranscriptPluginsProvider>
		),
	],
	args: { item: reconnectApp },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/Ask the workspace owner/)).toBeVisible();
		await expect(canvas.queryByRole("link")).toBeNull();
	},
};

export const MissingAccount: Story = {
	args: { item: unlinkedAccount },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("The tool reported an unlinked account."),
		).toBeVisible();
	},
};

export const UnverifiedReconnect: Story = {
	args: {
		item: {
			...TOOLS.codexAppFailed,
			rawOutput: {
				_meta: {
					_codex_apps: {
						connector_auth_failure: {
							is_auth_failure: true,
							auth_reason: "reauthentication_required",
							connector_id: "asdk_app_00000000000000000000000000000000",
							install_url: "https://example.invalid/redirect",
						},
					},
				},
			},
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await openRow(canvasElement, TOOLS.codexAppFailed.title);
		await expect(
			canvas.getByText("Could not load Stripe accounts."),
		).toBeVisible();
		await expect(canvas.queryByRole("link")).toBeNull();
		await expect(canvas.queryByRole("region")).toBeNull();
	},
};

export const RejectedCredential: Story = {
	decorators: [
		withLinear,
		(Story) => (
			<StoryRouter>
				<Story />
			</StoryRouter>
		),
	],
	args: {
		item: {
			...TOOLS.plugin,
			status: "failed",
			content: [],
			rawOutput: {
				_meta: {
					"sh.superset/error": { source: "auth", code: "credential_rejected" },
				},
			},
		},
	},
	play: async ({ canvasElement }) => {
		const link = await within(canvasElement).findByRole("link", {
			name: "Plugin settings",
		});
		await expect(link).toHaveAttribute("href", "/plugins/linear");
	},
};

export const PluginToolHyphenated: Story = {
	args: { item: TOOLS.pluginPdevHyphenated },
	decorators: [
		(Story) => (
			<TranscriptHarnessProvider value="pdev-acp">
				<TranscriptPluginsProvider
					value={[
						{
							name: "google-calendar",
							displayName: "Google Calendar",
							description: "",
						},
					]}
				>
					<Story />
				</TranscriptPluginsProvider>
			</TranscriptHarnessProvider>
		),
	],
};

export const PluginToolNotInstalled: Story = { args: { item: TOOLS.plugin } };

export const ParadevTaskChip: Story = { args: { item: TOOLS.paradevTask } };

export const KeyboardOpens: Story = {
	args: { item: TOOLS.command },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.tab();
		const trigger = canvas.getByRole("button", {
			name: "bun test packages/billing",
		});
		await expect(trigger).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(await canvas.findByText("exit 0")).toBeVisible();
	},
};

export const LongTitleNarrow: Story = {
	args: { item: TOOLS.longTitle },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^Run the full/);
		await expectLaidOut(canvasElement);
	},
};

export const RunningLongTitleNarrow: Story = {
	args: { item: { ...TOOLS.longTitle, status: "running" } },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await expectLaidOut(canvasElement);
		await expectEllipsisWhereCut(canvasElement);
	},
};

export const UnbrokenTitleNarrow: Story = {
	args: { item: TOOLS.unbrokenTitle },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^ThisIsOneVeryLong/);
		await expectLaidOut(canvasElement);
	},
};

export const LongPathNarrow: Story = {
	args: { item: TOOLS.editLongPath },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongDirectoryOpenNarrow: Story = {
	args: { item: TOOLS.editLongDirectory },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^Edited/);
		await expectLaidOut(canvasElement);
	},
};

export const LongFileNameOpenNarrow: Story = {
	args: { item: TOOLS.editLongPath },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^Edited/);
		await expect(
			within(canvasElement).getByRole("button", { name: "Copy path" }),
		).toBeVisible();
		await expectLaidOut(canvasElement);
	},
};

export const LongReadPathNarrow: Story = {
	args: { item: TOOLS.readLongPath },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongCommandOpenNarrow: Story = {
	args: { item: TOOLS.commandLong },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^bun run scripts/);
		await expectLaidOut(canvasElement);
	},
};

export const ParadevTaskChipNarrow: Story = {
	args: { item: TOOLS.paradevTask },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongCommandOpenWide: Story = {
	args: { item: TOOLS.commandLong },
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^bun run scripts/);
		await expectLaidOut(canvasElement);
	},
};
