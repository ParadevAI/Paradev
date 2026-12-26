import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import {
	type CloudAccountAgent,
	listCloudAccountAgents,
} from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useThemeStore } from "renderer/stores/theme";
import { darkTheme } from "shared/themes";
import { expect, fn, waitFor, within } from "storybook/test";
import {
	AgentAccountAdd,
	AgentAccountList,
	ClaudeSignInPanel,
	DeviceCodePanel,
} from "./components/AgentAccountStep";
import { CloudOnboardingDialog } from "./components/CloudOnboardingDialog";
import { WelcomeStep } from "./components/WelcomeStep";
import type { CloudOnboardingStep } from "./types";

useThemeStore.setState({ activeTheme: darkTheme });

const ALL_STEPS: CloudOnboardingStep[] = ["github", "account"];
const CLAUDE_ADDED = { claude: "ada@example.com" };

function Modal({
	steps,
	currentStep,
	children,
}: {
	steps: CloudOnboardingStep[];
	currentStep: CloudOnboardingStep | null;
	children: ReactNode;
}) {
	return (
		<CloudOnboardingDialog
			currentStep={currentStep}
			onClose={fn()}
			steps={steps}
		>
			{children}
		</CloudOnboardingDialog>
	);
}

function accountAgents(
	cloudAccounts: Record<string, string> = {},
	pdevEnabled = false,
): CloudAccountAgent[] {
	return listCloudAccountAgents((id) => pdevEnabled || id !== "pdev").map(
		(agent) => ({
			...agent,
			cloudAccountLabel: cloudAccounts[agent.id] ?? null,
		}),
	);
}

function AccountList({
	steps,
	cloudAccounts,
	pdevEnabled,
	pickedAgentId = "claude",
	loadError = null,
	fromLaunch = false,
}: {
	steps: CloudOnboardingStep[];
	cloudAccounts?: Record<string, string>;
	pdevEnabled?: boolean;
	pickedAgentId?: string;
	loadError?: string | null;
	fromLaunch?: boolean;
}) {
	return (
		<Modal currentStep="account" steps={steps}>
			<AgentAccountList
				agents={accountAgents(cloudAccounts, pdevEnabled)}
				loadError={loadError}
				onContinue={fn()}
				onOpenAgent={fn()}
				onRetry={fn()}
				onSkip={fromLaunch ? fn() : undefined}
				pickedAgentId={pickedAgentId}
			/>
		</Modal>
	);
}

function AccountAdd({
	steps,
	agentId,
	panel,
	sendsOnSave = false,
}: {
	steps: CloudOnboardingStep[];
	agentId: string;
	panel?: ReactNode;
	sendsOnSave?: boolean;
}) {
	const agent = accountAgents().find((candidate) => candidate.id === agentId);
	if (!agent) return null;
	return (
		<Modal currentStep="account" steps={steps}>
			<AgentAccountAdd
				agent={agent}
				onBack={fn()}
				onSubmit={fn()}
				panel={panel}
				sendsOnSave={sendsOnSave}
			/>
		</Modal>
	);
}

function TerminalPlaceholder() {
	return (
		<pre className="h-full font-mono text-xs text-muted-foreground">
			$ claude setup-token
		</pre>
	);
}

const meta = {
	parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const A1ConnectGitHub: Story = {
	render: () => (
		<Modal currentStep="github" steps={ALL_STEPS}>
			<ConnectGitHubStep
				accountAvailable
				accountLogin={null}
				appAccountLogin={null}
				isLoading={false}
				onContinue={fn()}
			/>
		</Modal>
	),
};

export const C1OpenedOnLaunch: Story = {
	render: () => (
		<Modal currentStep="github" steps={ALL_STEPS}>
			<ConnectGitHubStep
				accountAvailable
				accountLogin={null}
				appAccountLogin={null}
				isLoading={false}
				onContinue={fn()}
				onSkip={fn()}
			/>
		</Modal>
	),
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const skip = await page.findByRole("button", { name: "Skip" });
		await waitFor(() => expect(skip).toBeVisible());
		await expect(page.queryByText("Run on this computer")).toBeNull();
	},
};

export const C2Welcome: Story = {
	render: () => (
		<Modal currentStep={null} steps={ALL_STEPS}>
			<WelcomeStep onGetStarted={fn()} onSkip={fn()} />
		</Modal>
	),
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const start = await page.findByRole("button", { name: "Get started" });
		await waitFor(() => expect(start).toBeVisible());
		await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
	},
};

export const C3LaunchGitHubAlreadyConnected: Story = {
	render: () => (
		<Modal currentStep="github" steps={ALL_STEPS}>
			<ConnectGitHubStep
				accountAvailable
				accountLogin="ada"
				appAccountLogin="acme"
				isLoading={false}
				onContinue={fn()}
				onSkip={fn()}
			/>
		</Modal>
	),
};

export const C4LaunchAccountList: Story = {
	render: () => <AccountList fromLaunch steps={ALL_STEPS} />,
};

export const A2GitHubConnected: Story = {
	render: () => (
		<Modal currentStep="github" steps={ALL_STEPS}>
			<ConnectGitHubStep
				accountAvailable
				accountLogin="ada"
				appAccountLogin="acme"
				isLoading={false}
				onContinue={fn()}
			/>
		</Modal>
	),
};

export const A3AccountList: Story = {
	render: () => <AccountList steps={ALL_STEPS} />,
};

export const A4ClaudeAdd: Story = {
	render: () => <AccountAdd agentId="claude" steps={ALL_STEPS} />,
};

export const A5ClaudeSigningIn: Story = {
	render: () => (
		<AccountAdd
			agentId="claude"
			panel={
				<ClaudeSignInPanel
					agentLabel="Claude Code"
					onOpenSignInUrl={fn()}
					signInUrl="https://claude.ai/oauth/authorize?code=true"
					terminal={<TerminalPlaceholder />}
				/>
			}
			steps={ALL_STEPS}
		/>
	),
};

export const A6ClaudeAdded: Story = {
	render: () => <AccountList cloudAccounts={CLAUDE_ADDED} steps={ALL_STEPS} />,
};

export const A7CodexDeviceCode: Story = {
	render: () => (
		<AccountAdd
			agentId="codex"
			panel={
				<DeviceCodePanel
					onOpenChatgptSettings={fn()}
					onOpenSignInPage={fn()}
					onRestart={fn()}
					userCode="WXYZ-12345"
				/>
			}
			steps={ALL_STEPS}
		/>
	),
};

export const A7CodexSignInFailed: Story = {
	render: () => (
		<AccountAdd
			agentId="codex"
			panel={
				<DeviceCodePanel
					failure="Device code sign-in is not enabled for this account."
					onOpenChatgptSettings={fn()}
					onOpenSignInPage={fn()}
					onRestart={fn()}
					userCode={null}
				/>
			}
			steps={ALL_STEPS}
		/>
	),
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const settings = await page.findByRole("button", {
			name: /Open ChatGPT settings/,
		});
		await waitFor(() => expect(settings).toBeVisible());
	},
};

export const A8BothAdded: Story = {
	render: () => (
		<AccountList
			cloudAccounts={{ claude: "ada@example.com", codex: "ada@example.com" }}
			steps={ALL_STEPS}
		/>
	),
};

export const B1TeammateList: Story = {
	render: () => <AccountList steps={["account"]} />,
};

export const B1TeammateListWithPdev: Story = {
	render: () => (
		<AccountList pdevEnabled pickedAgentId="pdev" steps={["account"]} />
	),
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const included = await page.findByText("Included");
		await waitFor(() => expect(included).toBeVisible());
		await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
	},
};

export const B1ClaudePickedNotSetUp: Story = {
	render: () => <AccountList pdevEnabled steps={["account"]} />,
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const hint = await page.findByText(/to continue\./);
		await waitFor(() => expect(hint).toBeVisible());
		await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
	},
};

export const B1AccountsFailedToLoad: Story = {
	render: () => (
		<AccountList
			loadError="The agent router rejected the request."
			steps={["account"]}
		/>
	),
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const retry = await page.findByRole("button", { name: /Retry/ });
		await waitFor(() => expect(retry).toBeVisible());
		await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
	},
};

export const B2TeammateClaudeAdd: Story = {
	render: () => <AccountAdd agentId="claude" sendsOnSave steps={["account"]} />,
};

export const B3TeammateClaudeAdded: Story = {
	render: () => (
		<AccountList cloudAccounts={CLAUDE_ADDED} steps={["account"]} />
	),
};
