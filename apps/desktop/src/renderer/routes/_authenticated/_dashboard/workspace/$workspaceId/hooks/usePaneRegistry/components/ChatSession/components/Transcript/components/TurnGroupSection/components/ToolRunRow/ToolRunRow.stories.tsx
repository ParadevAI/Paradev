import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import type { Item, Reasoning, ToolCall } from "@superset/chat/protocol";
import { expectReachableByTab } from "renderer/lib/storybook/layoutChecks";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, userEvent, within } from "storybook/test";
import { TranscriptPluginsProvider } from "../../../../providers/TranscriptPluginsProvider";
import {
	adminDisabled,
	freezeNow,
	LONG_SENTENCE,
	LONG_WORD,
	reconnectApp,
	replayPluginCall,
	STARTED_MS,
	storySnapshot,
	subagentCall,
	TASK_CHILDREN,
	TOOLS,
	taskCall,
	toolCall,
	unlinkedAccount,
} from "../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "../../../ToolCallRow/storyChecks";
import { withNestedItems } from "../../../ToolCallRow/storyProviders";
import { ToolRunRow } from "./ToolRunRow";

const thinking: Reasoning = {
	id: "run-thinking",
	kind: "reasoning",
	startedAtMs: STARTED_MS,
	text: "The cart test fails on rounding, so read the helper first.",
};

function run(items: ToolCall[], steps: Item[] = items) {
	return {
		items,
		steps,
		stepTexts: steps.map((step) =>
			step.kind === "reasoning" ? (step as Reasoning).text : "",
		),
	};
}

const SETTLED = [TOOLS.read, TOOLS.search, TOOLS.edited, TOOLS.command];

const meta = {
	component: ToolRunRow,
	decorators: [paneDecorator, withNestedItems([])],
	beforeEach: () => freezeNow(),
	args: {
		rowKey: "run-1",
		collapsed: true,
		onToggle: fn(),
		...run(SETTLED),
	},
} satisfies Meta<typeof ToolRunRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.tab();
		await expect(within(canvasElement).getByRole("button")).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onToggle).toHaveBeenCalledWith("run-1", false);
	},
};

export const Expanded: Story = { args: { collapsed: false } };

const withPlugins: Decorator = (Story) => (
	<TranscriptPluginsProvider
		value={["Superhuman", "Slack", "Notion"].map((displayName) => ({
			name: displayName.toLowerCase(),
			displayName,
			description: "",
		}))}
	>
		<Story />
	</TranscriptPluginsProvider>
);

const mixed = [
	replayPluginCall("superhuman", "get_thread", unlinkedAccount.title, {
		content: unlinkedAccount.content,
	}),
	replayPluginCall(
		"codex_apps",
		"stripe.list_available_accounts_or_orgs",
		reconnectApp.title,
		{ ...(reconnectApp.rawOutput as object), content: reconnectApp.content },
	),
];

export const MixedPluginsRunning: Story = {
	decorators: [withPlugins],
	args: { active: true, ...run([...mixed, TOOLS.commandRunning]) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Used 2 tools" }),
		).toBeVisible();
		await expect(canvas.getByText("get_thread")).toBeVisible();
		await expect(
			canvas.getByText("list_available_accounts_or_orgs"),
		).toBeVisible();
		await expect(canvas.getAllByRole("region")).toHaveLength(2);
	},
};

export const MixedPluginsCollapsed: Story = {
	decorators: [withPlugins],
	parameters: { paneWidth: NARROW_PANE },
	args: run([...mixed, TOOLS.command]),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", {
				name: /Ran 1 command, used 2 tools.*2 failed/,
			}),
		).toBeVisible();
		await expect(
			canvas.getByRole("region", { name: "Superhuman" }),
		).toBeVisible();
		await expect(canvas.getByRole("region", { name: "Stripe" })).toBeVisible();
		await expectLaidOut(canvasElement);
	},
};

export const MixedPluginsExpanded: Story = {
	decorators: [withPlugins],
	args: { collapsed: false, ...run([...mixed, TOOLS.command]) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		for (const call of mixed)
			await userEvent.click(canvas.getByRole("button", { name: call.title }));
		await expect(canvas.getByText(/account_not_linked/)).toBeVisible();
		await expect(
			canvas.getByText("Could not load Stripe accounts."),
		).toBeVisible();
		await expect(canvas.getAllByRole("region")).toHaveLength(2);
	},
};

export const BlockedAfterReconnect: Story = {
	decorators: [withPlugins],
	parameters: { paneWidth: NARROW_PANE },
	args: run([
		...mixed,
		{ ...adminDisabled, id: "denied" },
		{ ...adminDisabled, id: "repeated" },
		{ ...reconnectApp, id: "stale" },
	]),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getAllByRole("region")).toHaveLength(2);
		await expect(
			canvas.getByText(/Your admin disabled this app/),
		).toBeVisible();
		await expect(
			canvas.getByText(/The tool reported an unlinked account/),
		).toBeVisible();
		await expect(canvas.queryByRole("link")).toBeNull();
		await expectLaidOut(canvasElement);
	},
};

export const TwoAccountProblems: Story = {
	decorators: [
		withPlugins,
		(Story) => (
			<StoryRouter>
				<Story />
			</StoryRouter>
		),
	],
	args: run([
		unlinkedAccount,
		{
			...unlinkedAccount,
			id: "rejected",
			content: [],
			rawOutput: {
				_meta: {
					"sh.superset/error": { source: "auth", code: "credential_rejected" },
				},
			},
		},
		{
			...unlinkedAccount,
			id: "unverified",
			content: [
				{ type: "text", text: '{"error":{"code":"PLUGIN_NOT_ALLOWED"}}' },
			],
		},
	]),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/The tool reported an unlinked account/),
		).toBeVisible();
		await expect(
			await canvas.findByRole("link", { name: "Plugin settings" }),
		).toHaveAttribute("href", "/plugins/superhuman");
		await expect(canvas.getAllByRole("region")).toHaveLength(2);
	},
};
export const LegacyPlugins: Story = {
	decorators: [withPlugins],
	args: {
		collapsed: false,
		...run([
			replayPluginCall(
				"slack",
				"search_messages",
				"mcp.slack.search_messages",
				{ message: "Timed out" },
			),
			replayPluginCall("notion", "notion-fetch", "mcp.notion.notion-fetch", {
				message: "Page unavailable",
			}),
			TOOLS.command,
		]),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Ran 1 command, used 2 tools")).toBeVisible();
		await expect(canvas.getByText("search_messages")).toBeVisible();
		await expect(canvas.getByText("notion-fetch")).toBeVisible();
		await expect(canvas.queryByRole("region")).toBeNull();
	},
};

const recoveryCalls = [
	reconnectApp,
	{ ...reconnectApp, id: "retry" },
	TOOLS.command,
];

export const CollapsedRecovery: Story = {
	parameters: { paneWidth: NARROW_PANE },
	args: run(recoveryCalls),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("2 failed")).toBeVisible();
		const card = canvas.getByRole("region", { name: "Stripe" });
		const link = within(card).getByRole("link", {
			name: "Reconnect in ChatGPT",
		});
		await expectReachableByTab(link, 3);
		await expectLaidOut(canvasElement);
	},
};

export const ReconnectWithAccount: Story = {
	decorators: [
		(Story) => (
			<TranscriptPluginsProvider value={[]} codexEmail="avery@acme.example">
				<Story />
			</TranscriptPluginsProvider>
		),
	],
	args: run(recoveryCalls),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/avery@acme.example/)).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Not now" })).toBeVisible();
	},
};

export const DismissedRecovery: Story = {
	decorators: [withPlugins],
	args: run(recoveryCalls),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Not now" }));
		await expect(canvas.queryByRole("region")).toBeNull();
		await expect(canvas.getByText("2 failed")).toBeVisible();
	},
};

const laterSuccess = toolCall({
	id: "list-customers",
	toolKind: "other",
	title: "codex_apps: stripe.list_customers",
	toolName: "codex_apps/stripe.list_customers",
	mcpServer: { name: "codex_apps", tool: "stripe.list_customers" },
	startedAtMs: STARTED_MS + 5000,
	content: [],
});

export const ReconnectedInLaterRun: Story = {
	decorators: [
		(Story) => (
			<TranscriptPluginsProvider
				value={[]}
				items={storySnapshot([...recoveryCalls, laterSuccess]).items}
			>
				<Story />
			</TranscriptPluginsProvider>
		),
	],
	args: { ...run(recoveryCalls), collapsed: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("region")).toBeNull();
		await expect(
			canvas.getAllByText("list_available_accounts_or_orgs"),
		).toHaveLength(2);
	},
};

export const OwnerManagedAfterSuccess: Story = {
	decorators: [
		(Story) => (
			<TranscriptPluginsProvider
				value={[]}
				access="owner"
				items={storySnapshot([...recoveryCalls, laterSuccess]).items}
			>
				<Story />
			</TranscriptPluginsProvider>
		),
	],
	args: run(recoveryCalls),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Ask the workspace owner to manage this connection."),
		).toBeVisible();
		await expect(
			canvas.queryByRole("link", { name: "Reconnect in ChatGPT" }),
		).toBeNull();
		await expect(canvas.queryByRole("button", { name: "Not now" })).toBeNull();
	},
};

export const ExpandedRecovery: Story = {
	args: { ...run(recoveryCalls), collapsed: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getAllByText("list_available_accounts_or_orgs"),
		).toHaveLength(2);
		await expect(
			canvas.getByRole("link", { name: "Reconnect in ChatGPT" }),
		).toBeVisible();
	},
};

export const FailedCollapsed: Story = {
	parameters: { paneWidth: NARROW_PANE },
	args: run([TOOLS.commandFailed, TOOLS.codexAppFailed, TOOLS.editDeclined]),
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("2 failed")).toBeVisible();
		await expectLaidOut(canvasElement);
	},
};

export const WithThinking: Story = {
	args: {
		collapsed: false,
		...run(SETTLED, [
			TOOLS.read,
			thinking,
			TOOLS.search,
			TOOLS.edited,
			TOOLS.command,
		]),
	},
};

/** Every call still running: the summary sweeps. */
export const AllRunning: Story = {
	args: run([TOOLS.editing, TOOLS.commandRunning, TOOLS.list]),
	play: async ({ canvasElement }) => {
		const bright =
			canvasElement.querySelector<HTMLElement>("button [data-text]");
		const grey = bright?.parentElement?.parentElement;
		if (!bright || !grey) throw new Error("No sweeping summary");
		await expect(bright.dataset.text).toBe(grey.firstChild?.textContent);
		await expect(getComputedStyle(grey, "::first-letter").textTransform).toBe(
			getComputedStyle(grey).textTransform,
		);
	},
};

/** Collapsed with one call running: that call shows under the summary. */
export const CollapsedWithCurrent: Story = {
	args: run([...SETTLED, TOOLS.commandRunning]),
};

/** The run of the working turn shows its last three steps. */
export const ActiveTail: Story = {
	args: { active: true, ...run([...SETTLED, TOOLS.commandRunning]) },
};

export const FailedSteps: Story = {
	args: {
		collapsed: false,
		...run([TOOLS.editFailed, TOOLS.commandFailed, TOOLS.editDeclined]),
	},
};

export const NestedTask: Story = {
	args: {
		collapsed: false,
		...run([taskCall, TOOLS.read]),
		childLists: [TASK_CHILDREN, undefined],
	},
	decorators: [withNestedItems([taskCall, ...TASK_CHILDREN, TOOLS.read])],
};

export const Subagents: Story = {
	args: {
		collapsed: false,
		...run([
			subagentCall(),
			subagentCall({
				id: "subagent-2",
				title: "Test writer",
				subagentStatus: "idle",
				status: "completed",
			}),
		]),
	},
};

const manySteps = Array.from({ length: 40 }, (_, index) =>
	toolCall({
		...[
			TOOLS.readLongPath,
			TOOLS.commandLong,
			TOOLS.editLongPath,
			TOOLS.unbrokenTitle,
		][index % 4],
		id: `many-${index}`,
	}),
);

export const ManyLongStepsNarrow: Story = {
	args: { collapsed: false, ...run(manySteps) },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const ManyLongStepsWide: Story = {
	args: { collapsed: false, ...run(manySteps) },
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongThinkingNarrow: Story = {
	args: {
		collapsed: false,
		...run(
			[TOOLS.read],
			[{ ...thinking, text: `${LONG_SENTENCE} ${LONG_WORD}` }, TOOLS.read],
		),
	},
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const PendingAdminDecision: Story = {
	decorators: [withPlugins],
	args: run([
		reconnectApp,
		{
			...adminDisabled,
			id: "outline",
			bodyOmitted: true,
			rawOutput: undefined,
			content: [],
		},
	]),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("link")).toBeNull();
		await expect(canvas.getByText(/2 failed/)).toBeVisible();
	},
};

const allowedMarketplace = "organization-11111111-0000-4000-8000-000000000000";
const rejectedMarketplace = "organization-22222222-0000-4000-8000-000000000000";

export const SeparateMarketplaces: Story = {
	decorators: [
		(Story) => (
			<StoryRouter>
				<Story />
			</StoryRouter>
		),
		(Story) => (
			<TranscriptPluginsProvider
				environmentConfig={`[mcp]\nallow = ["superhuman@${allowedMarketplace}"]`}
				value={["superset", rejectedMarketplace, allowedMarketplace].map(
					(marketplace) => ({
						name: "superhuman",
						marketplace,
						displayName:
							marketplace === allowedMarketplace ? "Team mail" : "Other mail",
						description: "",
					}),
				)}
			>
				<Story />
			</TranscriptPluginsProvider>
		),
	],
	args: run(
		["superhuman-22222222", "superhuman", "superhuman-11111111"].map(
			(name) => ({
				...unlinkedAccount,
				id: name,
				mcpServer: { name, tool: "get_thread" },
				content: [],
				rawOutput: {
					_meta: {
						"sh.superset/error": { source: "auth", code: "needs_auth" },
					},
				},
			}),
		),
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const denied = within(canvas.getByRole("region", { name: "Other mail" }));
		await expect(denied.getByText(/This environment blocks/)).toBeVisible();
		await expect(denied.queryByRole("link")).toBeNull();
		const allowed = within(canvas.getByRole("region", { name: "Team mail" }));
		await expect(
			await allowed.findByRole("link", { name: "Plugin settings" }),
		).toHaveAttribute(
			"href",
			`/plugins/superhuman?marketplace=${allowedMarketplace}`,
		);
		await expect(canvas.getAllByRole("region")).toHaveLength(2);
	},
};
