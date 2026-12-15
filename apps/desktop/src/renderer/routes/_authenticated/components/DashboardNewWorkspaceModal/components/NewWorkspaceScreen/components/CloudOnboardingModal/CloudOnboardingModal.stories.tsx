import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import {
	type CloudAccountAgent,
	listCloudAccountAgents,
} from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useThemeStore } from "renderer/stores/theme";
import { darkTheme, lightTheme } from "shared/themes";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	AgentAccountAdd,
	AgentAccountList,
	ClaudeSignInPanel,
	DeviceCodePanel,
} from "./components/AgentAccountStep";
import { CloudOnboardingDialog } from "./components/CloudOnboardingDialog";
import { WaysOut } from "./components/WaysOut";
import type { CloudOnboardingStep } from "./types";

const ALL_STEPS: CloudOnboardingStep[] = ["github", "account"];
const CLAUDE_ADDED = { claude: "ada@example.com" };

function Modal({
	steps,
	currentStep,
	sendsOnFinish = true,
	children,
}: {
	steps: CloudOnboardingStep[];
	currentStep: CloudOnboardingStep | null;
	sendsOnFinish?: boolean;
	children: ReactNode;
}) {
	return (
		<CloudOnboardingDialog
			currentStep={currentStep}
			footer={
				<WaysOut
					builtInAgentLabel={currentStep === "account" ? "pdev" : null}
					onRunOnThisComputer={fn()}
					onUseBuiltInAgent={fn()}
					sendsOnFinish={sendsOnFinish}
				/>
			}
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
}: {
	steps: CloudOnboardingStep[];
	cloudAccounts?: Record<string, string>;
	pdevEnabled?: boolean;
	pickedAgentId?: string;
	loadError?: string | null;
}) {
	return (
		<Modal currentStep="account" steps={steps}>
			<AgentAccountList
				agents={accountAgents(cloudAccounts, pdevEnabled)}
				loadError={loadError}
				onContinue={fn()}
				onOpenAgent={fn()}
				onRetry={fn()}
				pickedAgentId={pickedAgentId}
			/>
		</Modal>
	);
}

function AccountAdd({
	steps,
	agentId,
	panel,
	error,
	sendsOnSave = false,
	otherAgent = false,
}: {
	steps: CloudOnboardingStep[];
	agentId: string;
	panel?: ReactNode;
	error?: string;
	sendsOnSave?: boolean;
	/** The form of an agent that is not the one picked for the send. */
	otherAgent?: boolean;
}) {
	const agent = accountAgents().find((candidate) => candidate.id === agentId);
	if (!agent) return null;
	return (
		<Modal currentStep="account" sendsOnFinish={!otherAgent} steps={steps}>
			<AgentAccountAdd
				agent={agent}
				error={error}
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
	decorators: [
		(Story, { globals }) => {
			useThemeStore.setState({
				activeTheme: globals.theme === "light" ? lightTheme : darkTheme,
			});
			return <Story />;
		},
	],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const A0GitHubLoading: Story = {
	render: () => (
		<Modal currentStep="github" steps={ALL_STEPS}>
			<ConnectGitHubStep
				accountAvailable
				accountLogin={null}
				appAccountLogin={null}
				isLoading
				onContinue={fn()}
			/>
		</Modal>
	),
};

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
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const claude = await page.findByRole("button", { name: /Claude/ });
		await waitFor(() => expect(claude).toHaveFocus());
	},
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
		await expect(page.getByRole("button", { name: "Send" })).toHaveFocus();
	},
};

export const B1ClaudePickedNotSetUp: Story = {
	render: () => <AccountList pdevEnabled steps={["account"]} />,
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const hint = await page.findByText(/to continue\./);
		await waitFor(() => expect(hint).toBeVisible());
		await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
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
		await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
	},
};

export const B2TeammateClaudeAdd: Story = {
	render: () => <AccountAdd agentId="claude" sendsOnSave steps={["account"]} />,
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const signIn = await page.findByRole("radio", {
			name: /Sign in with Claude/,
		});
		await waitFor(() => expect(signIn).toHaveFocus());
		const setupToken = page.getByRole("radio", { name: /Paste a setup token/ });
		const apiKey = page.getByRole("radio", { name: /Use an API key/ });
		// Radix selects on arrow keys only while the key is still down.
		await userEvent.keyboard("{ArrowDown>}");
		await waitFor(() => expect(setupToken).toBeChecked());
		await userEvent.keyboard("{/ArrowDown}{ArrowDown>}");
		await waitFor(() => expect(apiKey).toBeChecked());
		await userEvent.keyboard("{/ArrowDown}");
		await expect(apiKey).toHaveFocus();
		await expect(
			page.getByLabelText("Use an API key", { selector: "input" }),
		).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Save and send" }),
		).toBeDisabled();
	},
};

export const B2SaveFailed: Story = {
	render: () => (
		<AccountAdd
			agentId="claude"
			error="This key was not accepted. Check that it is active and try again."
			sendsOnSave
			steps={["account"]}
		/>
	),
};

export const B2OtherAgentSavesOnly: Story = {
	render: () => <AccountAdd agentId="agy" otherAgent steps={["account"]} />,
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		await page.findByRole("button", { name: "Save" });
		await expect(page.queryByText(/Your prompt is sent/)).toBeNull();
	},
};

export const B3LongAccountEmail: Story = {
	render: () => (
		<AccountList
			cloudAccounts={{
				claude:
					"maximilian.vonhohenlohe-langenburg@engineering.example-corp.com",
			}}
			pdevEnabled
			steps={["account"]}
		/>
	),
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const email = await page.findByText(/maximilian/);
		await waitFor(() => expect(email).toBeVisible());
		await expect(page.getByText("Claude", { exact: true })).toBeVisible();
	},
};

export const B3TeammateClaudeAdded: Story = {
	render: () => (
		<AccountList cloudAccounts={CLAUDE_ADDED} steps={["account"]} />
	),
};
