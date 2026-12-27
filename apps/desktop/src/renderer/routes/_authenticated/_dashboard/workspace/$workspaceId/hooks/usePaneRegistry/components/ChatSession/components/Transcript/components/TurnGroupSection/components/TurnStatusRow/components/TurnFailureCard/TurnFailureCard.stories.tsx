import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import {
	HOST_USAGE_QUOTA_QUERY_KEY,
	type UsageAccount,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	type AgentSignIn,
	type TurnFailureActions,
	TurnFailureActionsProvider,
} from "../../../../../../../../providers/TurnFailureActionsProvider";
import { LONG_SENTENCE, LONG_WORD } from "../../../../../ToolCallRow/fixtures";
import {
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
} from "../../../../../ToolCallRow/storyChecks";
import { TurnFailureCard } from "./TurnFailureCard";

async function openMenu(canvasElement: HTMLElement) {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "More actions" }),
	);
	const menu = await within(document.body).findByRole("menu");
	await waitFor(() => expect(menu).toBeVisible());
	return within(menu);
}

async function showDetails(canvasElement: HTMLElement) {
	const menu = await openMenu(canvasElement);
	await userEvent.click(menu.getByRole("menuitem", { name: "Show details" }));
	const details = await within(canvasElement).findByLabelText("Details");
	await expect(details).toBeVisible();
	return details;
}

const meta = {
	component: TurnFailureCard,
	decorators: [
		(Story) => (
			<TurnFailureActionsProvider
				value={{
					blocked: false,
					continueTask: fn(),
					changeModel: fn(),
					dismissed: new Set(),
					setDismissed: fn(),
				}}
			>
				<div className="w-[40rem]">
					<Story />
				</div>
			</TurnFailureActionsProvider>
		),
	],
	args: { latest: true, turnId: "t1", error: undefined },
} satisfies Meta<typeof TurnFailureCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SpendLimit: Story = {
	args: {
		error: {
			message:
				'API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"You have reached your specified workspace API usage limits. You will regain access on 2026-12-01 at 00:00 UTC."}}',
		},
	},
};

/** Claude on a model that the account has no usage credits for. */
export const UsageCreditsRequired: Story = {
	args: {
		error: {
			kind: "unknown",
			message:
				"Internal error: API Error: Request rejected (429) · Usage credits are required for this model.",
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Usage limit reached")).toBeVisible();
		const menu = await openMenu(canvasElement);
		await expect(
			menu.getByRole("menuitem", { name: "Change model" }),
		).toBeVisible();
	},
};

export const SpendLimitDetails: Story = {
	args: SpendLimit.args,
	play: async ({ canvasElement }) => {
		await showDetails(canvasElement);
	},
};

export const Crashed: Story = {
	args: {
		error: {
			kind: "crashed",
			message: "acp agent exited (code 1)",
			detail: "Segmentation fault",
		},
	},
};

export const CopyError: Story = {
	args: Crashed.args,
	beforeEach: () => {
		const writeText = navigator.clipboard.writeText;
		navigator.clipboard.writeText = async () => {};
		return () => {
			navigator.clipboard.writeText = writeText;
		};
	},
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await userEvent.click(menu.getByRole("menuitem", { name: "Copy error" }));
		await expect(
			await menu.findByRole("menuitem", { name: "Copied" }),
		).toBeVisible();
	},
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Any value starting with "bad" is refused, so the error states can be tried. */
async function check(value: string): Promise<void> {
	await wait(1200);
	if (value.startsWith("bad")) {
		throw new Error("The provider refused it: invalid or expired.");
	}
}

const localClaude: AgentSignIn = {
	label: "Claude",
	mode: "command",
	command: "claude auth login",
};

const cloudClaude: AgentSignIn = {
	label: "Claude",
	mode: "token",
	saveToken: check,
	saveApiKey: check,
};

const cloudCodex: AgentSignIn = {
	label: "Codex",
	mode: "device",
	openUrl: fn(),
	startDeviceCode: async () => {
		await wait(400);
		return {
			userCode: "K7QM-4XPD",
			verificationUrl: "https://auth.openai.com/codex/device",
			handle: "handle",
			intervalSeconds: 5,
		};
	},
	waitForDeviceCode: async (_code, signal) => {
		await wait(4000);
		signal.throwIfAborted();
	},
	saveApiKey: check,
};

function withSignIn(
	agentSignIn: AgentSignIn,
	restarts = true,
	restartMs = 1500,
) {
	return (Story: () => React.JSX.Element) => (
		<TurnFailureActionsProvider
			value={{
				blocked: false,
				continueTask: fn(),
				restartAndContinue: async () => {
					await wait(restartMs);
					return restarts;
				},
				agentSignIn,
				dismissed: new Set(),
				setDismissed: fn(),
			}}
		>
			<div className="w-[40rem]">
				<Story />
			</div>
		</TurnFailureActionsProvider>
	);
}

const claudeAuthError = {
	kind: "auth" as const,
	message: "Invalid API key · Please run /login",
};

async function openSignIn(canvasElement: HTMLElement) {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "Sign in" }),
	);
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return within(dialog);
}

export const LocalSignIn: Story = {
	args: { error: { ...claudeAuthError, loginCommand: "claude auth login" } },
	decorators: [withSignIn(localClaude)],
	play: async ({ canvasElement }) => {
		const dialog = await openSignIn(canvasElement);
		await expect(dialog.getByText("claude auth login")).toBeVisible();
	},
};

/** Paste any token to sign in; one starting with "bad" shows the error. */
export const CloudClaudeSignIn: Story = {
	args: { error: claudeAuthError },
	decorators: [withSignIn(cloudClaude)],
	play: async ({ canvasElement }) => {
		const dialog = await openSignIn(canvasElement);
		await expect(dialog.getByLabelText("Token")).toBeVisible();
	},
};

export const CloudClaudeRestartFails: Story = {
	args: { error: claudeAuthError },
	decorators: [
		withSignIn({ ...cloudClaude, saveToken: async () => {} }, false, 0),
	],
	play: async ({ canvasElement }) => {
		const dialog = await openSignIn(canvasElement);
		await userEvent.type(
			dialog.getByLabelText("Token"),
			"sk-ant-oat01-story-token",
		);
		await userEvent.click(dialog.getByRole("button", { name: "Sign in" }));
		await expect(
			await dialog.findByText("Signed in, but Claude did not restart."),
		).toBeVisible();
	},
};

/** The code is approved by itself after four seconds. */
export const CloudCodexSignIn: Story = {
	args: {
		error: {
			kind: "auth",
			message: "Your access token could not be refreshed. Please log in again.",
		},
	},
	decorators: [withSignIn(cloudCodex)],
};

export const ManualSignInIsUnchanged: Story = {
	args: { error: claudeAuthError },
	decorators: [
		(Story) => (
			<TurnFailureActionsProvider
				value={{
					blocked: false,
					continueTask: fn(),
					restartAndContinue: async () => true,
					agentSignIn: cloudClaude,
					manualSignIn: true,
					openAgentSettings: fn(),
					dismissed: new Set(),
					setDismissed: fn(),
				}}
			>
				<div className="w-[40rem]">
					<Story />
				</div>
			</TurnFailureActionsProvider>
		),
	],
};

function withActions(actions: Partial<TurnFailureActions>) {
	return (Story: () => React.JSX.Element) => (
		<TurnFailureActionsProvider
			value={{
				blocked: false,
				continueTask: fn(),
				changeModel: fn(),
				dismissed: new Set(),
				setDismissed: fn(),
				...actions,
			}}
		>
			<Story />
		</TurnFailureActionsProvider>
	);
}

export const Timeout: Story = {
	args: {
		error: {
			kind: "timeout",
			message: "No answer from the agent for 5 minutes.",
		},
	},
};

export const Network: Story = {
	args: { error: { kind: "network", message: "fetch failed: ECONNRESET" } },
};

export const ModelUnavailable: Story = {
	args: {
		error: {
			kind: "model_unavailable",
			message: "The model claude-legacy-1 is not available for this account.",
		},
	},
};

export const Refused: Story = {
	args: { error: { kind: "refused", message: "The model stopped the reply." } },
};

export const Unknown: Story = {
	args: { error: { message: "Something unexpected happened in the agent." } },
};

/** No error text at all: only the title and actions. */
export const NoMessage: Story = { args: { error: undefined } };

export const ContextTooLong: Story = {
	args: {
		error: {
			kind: "context_too_long",
			message: "prompt is too long: 214332 tokens > 200000 maximum",
		},
	},
	decorators: [withActions({ startNewChat: async () => true })],
};

const recoverConversation = fn(async () => true);

export const LostConversation: Story = {
	args: { error: { kind: "session_lost", message: "Resource not found" } },
	decorators: [
		withActions({
			continueAfterFailure: recoverConversation,
			startNewChat: async () => true,
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const menu = await openMenu(canvasElement);
		await expect(
			menu.getByRole("menuitem", { name: "Start a new chat" }),
		).toBeVisible();
		await userEvent.keyboard("{Escape}");
		await waitFor(() =>
			expect(within(document.body).queryByRole("menu")).toBeNull(),
		);
		await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
		await expect(recoverConversation).toHaveBeenCalledTimes(1);
		await expect(
			canvas.getByRole("button", { name: "Continuing…" }),
		).toBeDisabled();
	},
};

export const NewChatFails: Story = {
	args: { error: { kind: "session_lost", message: "Session not found." } },
	decorators: [withActions({ startNewChat: async () => false })],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Start a new chat" }),
		);
		await expect(
			await canvas.findByText("Couldn't start a new chat."),
		).toBeVisible();
	},
};

/** Auth failure with no in-app sign-in: Sign in shows the terminal command. */
export const SignInCommandShown: Story = {
	args: { error: { ...claudeAuthError, loginCommand: "claude auth login" } },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const toggle = canvas.getByRole("button", { name: "Sign in" });
		await userEvent.click(toggle);
		await expect(toggle).toHaveAttribute("aria-expanded", "true");
		await expect(canvas.getByText("claude auth login")).toBeVisible();
	},
};

/** A turn is running: the actions wait. */
export const Blocked: Story = {
	args: Timeout.args,
	decorators: [withActions({ blocked: true })],
};

/** An older failure keeps its text but offers no recovery. */
export const NotLatest: Story = { args: { ...Timeout.args, latest: false } };

export const Dismissed: Story = {
	args: Timeout.args,
	decorators: [withActions({ dismissed: new Set(["t1"]) })],
};

export const LimitDismissed: Story = {
	args: SpendLimit.args,
	decorators: [withActions({ dismissed: new Set(["t1"]) })],
};

/** A read-only transcript: no actions and no dismiss button. */
export const ReadOnly: Story = {
	args: Timeout.args,
	decorators: [
		(Story) => (
			<TurnFailureActionsProvider value={null}>
				<Story />
			</TurnFailureActionsProvider>
		),
	],
};

export const LongDetailsExpanded: Story = {
	args: {
		error: {
			kind: "crashed",
			message: LONG_SENTENCE,
			detail: Array.from(
				{ length: 40 },
				(_, index) => `    at frame${index} (agent.js:${index + 10}:4)`,
			).join("\n"),
		},
	},
	play: async ({ canvasElement }) => {
		await showDetails(canvasElement);
	},
};

export const UnbrokenTextNarrow: Story = {
	args: {
		error: {
			kind: "crashed",
			message: LONG_WORD,
			detail: `${LONG_WORD}${LONG_WORD}`,
		},
	},
	decorators: [paneDecorator],
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const DismissedLongNarrow: Story = {
	args: {
		error: { kind: "crashed", message: `${LONG_SENTENCE} ${LONG_WORD}` },
	},
	decorators: [paneDecorator, withActions({ dismissed: new Set(["t1"]) })],
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

const LIMIT_RESETS_AT = new Date("2026-12-04T22:00:00.000Z");

function claudeLogin(
	selection: string | null,
	email: string,
	usedPercent: number,
): UsageAccount {
	return {
		agent: "claude",
		credentialKind: "subscription",
		accountKey: selection ?? "system",
		sourceLabel: selection ?? "~/.claude",
		email,
		plan: "Max",
		status: "ok",
		statusDetail: null,
		windows: [
			{
				id: "five_hour",
				label: "5-hour",
				usedPercent,
				resetsAt: LIMIT_RESETS_AT,
			},
		],
		creditsBalance: null,
		extraUsage: null,
		selection,
		isDefault: selection === null,
		fetchedAt: new Date("2026-12-04T20:00:00.000Z"),
	};
}

const PERSONAL_ROUTER_ACCOUNT: RouterAccount = {
	id: "personal",
	agent: "claude",
	kind: "subscription",
	provider: "anthropic",
	label: "personal",
	email: null,
	plan: null,
	hint: "…QAAA",
	isDefault: true,
	priority: 1,
	status: "ok",
	statusDetail: null,
	quota: [
		{ id: "seven_day", label: "Weekly", usedPercent: 49, resetsAt: null },
	],
	quotaAt: null,
	expiresAt: null,
	lastUsedAt: null,
	createdAt: "2026-11-01T00:00:00.000Z",
};

function WithAccounts(Story: () => React.JSX.Element) {
	const [client] = useState(() => {
		const queryClient = new QueryClient();
		queryClient.setQueryData(
			[...HOST_USAGE_QUOTA_QUERY_KEY, null],
			[
				claudeLogin(null, "work@example.com", 100),
				claudeLogin("/profiles/personal", "personal@example.com", 32),
			],
		);
		queryClient.setQueryData(["host-agent-router", "accounts", null], {
			accounts: [PERSONAL_ROUTER_ACCOUNT],
			localDefaultAgents: ["claude"],
		});
		return queryClient;
	});
	return (
		<QueryClientProvider client={client}>
			<Story />
		</QueryClientProvider>
	);
}

const switchAccount = fn(async () => {});

/** The chat's own login hit its limit; the card moves the chat to another login or a router account. */
export const UsageLimitAccountMenu: Story = {
	args: {
		error: {
			kind: "usage_limit",
			message: "You've hit your Fable limit · resets 10pm",
		},
	},
	decorators: [
		withActions({
			accountSwitch: {
				agent: "claude",
				hostUrl: null,
				sessionAccount: {
					agent: "claude",
					selection: null,
					credentialKind: "subscription",
					identity: "work",
					email: "work@example.com",
				},
				onSwitch: switchAccount,
			},
		}),
		WithAccounts,
	],
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Switch account" }),
		);
		const menu = within(document.body);
		const routerRow = await menu.findByRole("menuitem", {
			name: /^personal(?!@)/,
		});
		await waitFor(() => expect(routerRow).toBeVisible());
		await expect(routerRow).not.toHaveAttribute("aria-disabled");
		await expect(
			menu.getByRole("menuitem", { name: /work@example.com/ }),
		).toHaveAttribute("aria-disabled", "true");
		await userEvent.click(routerRow);
		await expect(switchAccount).toHaveBeenCalledWith(expect.any(Function), {
			stoppedByLimit: true,
		});
	},
};

export const SpendLimitNarrow: Story = {
	args: SpendLimit.args,
	decorators: [paneDecorator],
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await showDetails(canvasElement);
		await expectLaidOut(canvasElement);
	},
};
