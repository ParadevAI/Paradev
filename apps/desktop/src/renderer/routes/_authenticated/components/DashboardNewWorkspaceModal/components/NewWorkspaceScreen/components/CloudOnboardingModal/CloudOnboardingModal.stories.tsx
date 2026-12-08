import type { Meta, StoryObj } from "@storybook/react-vite";
import { Toaster, toast } from "@superset/ui/sonner";
import { type ReactNode, useEffect } from "react";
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
import { ConnectGitHubStep } from "./components/ConnectGitHubStep";
import type { CloudOnboardingStep } from "./types";

useThemeStore.setState({ activeTheme: darkTheme });

const ALL_STEPS: CloudOnboardingStep[] = ["github", "account"];
const CLAUDE_ADDED = { claude: "ada@example.com" };

const cloudTrpcMocks = {
	"githubUser.connect": () => ({ url: "https://github.com" }),
};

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
}: {
	steps: CloudOnboardingStep[];
	cloudAccounts?: Record<string, string>;
	pdevEnabled?: boolean;
	pickedAgentId?: string;
}) {
	return (
		<Modal currentStep="account" steps={steps}>
			<AgentAccountList
				agents={accountAgents(cloudAccounts, pdevEnabled)}
				onContinue={fn()}
				onOpenAgent={fn()}
				pickedAgentId={pickedAgentId}
				standalone={steps.length === 1}
			/>
		</Modal>
	);
}

function AccountAdd({
	steps,
	agentId,
	cloudAccounts,
	panel,
}: {
	steps: CloudOnboardingStep[];
	agentId: string;
	cloudAccounts?: Record<string, string>;
	panel?: ReactNode;
}) {
	const agent = accountAgents(cloudAccounts).find(
		(candidate) => candidate.id === agentId,
	);
	if (!agent) return null;
	return (
		<Modal currentStep="account" steps={steps}>
			<AgentAccountAdd
				agent={agent}
				onBack={fn()}
				onSubmit={fn()}
				panel={panel}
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

function StartingToast() {
	useEffect(() => {
		const id = toast.loading("Starting cloud workspace…", {
			description: "Fix the typo in the page title",
		});
		return () => {
			toast.dismiss(id);
		};
	}, []);
	return null;
}

const meta = {
	title: "NewWorkspace/CloudOnboardingModal",
	parameters: { layout: "fullscreen", cloudTrpcMocks },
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
				onInstallApp={fn()}
			/>
		</Modal>
	),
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
				onInstallApp={fn()}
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
			cloudAccounts={CLAUDE_ADDED}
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

export const A8BothAdded: Story = {
	render: () => (
		<AccountList
			cloudAccounts={{ claude: "ada@example.com", codex: "ada@example.com" }}
			steps={ALL_STEPS}
		/>
	),
};

export const A9WorkspaceStarting: Story = {
	render: () => (
		<>
			<Toaster position="bottom-right" />
			<StartingToast />
		</>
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
		const hint = await page.findByText(/to continue, or pick another agent/);
		await waitFor(() => expect(hint).toBeVisible());
		await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
	},
};

export const B2TeammateClaudeAdd: Story = {
	render: () => <AccountAdd agentId="claude" steps={["account"]} />,
};

export const B3TeammateClaudeAdded: Story = {
	render: () => (
		<AccountList cloudAccounts={CLAUDE_ADDED} steps={["account"]} />
	),
};
