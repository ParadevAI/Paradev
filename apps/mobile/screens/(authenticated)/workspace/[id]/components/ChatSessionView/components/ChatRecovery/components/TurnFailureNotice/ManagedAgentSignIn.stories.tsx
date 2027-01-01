import type { Meta, StoryObj } from "@storybook/react-native";
import { emptySnapshot } from "@superset/chat/core";
import {
	ArrowUpRight,
	CheckCircle2,
	Cloud,
	KeyRound,
	X,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, ScrollView, View } from "react-native";
import { action } from "storybook/actions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { AGENT_ICONS } from "@/lib/agent-icons";
import {
	loginCommand,
	restartAgent,
} from "../../../../../../hooks/useChatRecovery/utils/turnRecovery";
import { UserMessageBubble } from "../../../../../ChatRowView/components/UserMessageBubble";
import { SystemLine } from "../../../../../SystemLine";
import { TurnFailureNotice } from "./TurnFailureNotice";

type Scenario =
	| "owner"
	| "claude"
	| "restart"
	| "refresh"
	| "queued"
	| "guest"
	| "manual"
	| "offline"
	| "local";
type Step =
	| "chat"
	| "start"
	| "code"
	| "key"
	| "refreshing"
	| "restarting"
	| "failed"
	| "done"
	| "terminal";

const prompt = "Check whether this branch is up to date with main.";
const fallback = {
	manual:
		"This workspace uses manual sign-in. Use your own Codex setup, then continue here.",
	offline: "Connect a host that supports managed accounts to sign in to Codex.",
};
const trace = action("Mock host");
function unexpected(): never {
	throw Error("Unexpected fallback on a managed host");
}

function ManagedAgentSignIn({ scenario }: { scenario: Scenario }) {
	const agent = scenario === "claude" ? "claude" : "codex";
	const label = agent === "claude" ? "Claude Code" : "Codex";
	const [step, setStep] = useState<Step>("chat");
	const [copied, setCopied] = useState(false);
	const [error, setError] = useState<string>();
	const [dismissed, setDismissed] = useState(false);
	const attempt = useRef(0);
	const failedOnce = useRef(false);
	const busy = step === "refreshing" || step === "restarting";
	const sheet = step !== "chat" && step !== "done" && step !== "terminal";
	const managed =
		scenario === "owner" ||
		scenario === "claude" ||
		scenario === "restart" ||
		scenario === "refresh";
	const go = (next: Step) => {
		attempt.current++;
		setError(undefined);
		setStep(next);
	};
	useEffect(
		() => () => {
			attempt.current++;
		},
		[],
	);
	const resume = async (refresh: boolean) => {
		const current = ++attempt.current;
		if (refresh) {
			setStep("refreshing");
			trace("workspace.agentRouter.accounts");
			await new Promise((resolve) => setTimeout(resolve, 450));
			if (attempt.current !== current) return;
			if (scenario === "refresh" && !failedOnce.current) {
				failedOnce.current = true;
				setError("Couldn’t refresh workspace accounts. Try again.");
				setStep("start");
				return;
			}
		}
		setStep("restarting");
		const session = await restartAgent({
			workspaceId: "demo",
			sessionId: "original",
			commandId: "resume-original",
			snapshot: { ...emptySnapshot(), cursor: { epoch: "demo", seq: 3 } },
			content: [{ type: "text", text: prompt }],
			clientFor: unexpected,
			transport: {
				createSession: unexpected,
				getSession: unexpected,
				prompt: unexpected,
				recoverTurn: async (input) => {
					trace("workspace.recoverTurn", input);
					await new Promise((resolve) => setTimeout(resolve, 600));
					if (scenario === "restart" && !failedOnce.current) {
						failedOnce.current = true;
						return null;
					}
					return "resumed";
				},
			},
		});
		if (attempt.current === current) setStep(session ? "done" : "failed");
	};
	const start = () => {
		setCopied(false);
		go("code");
		trace("active.agentRouter.startChatgptSignIn");
		trace("open verification page (simulated)");
		trace("active.agentRouter.pollChatgptSignIn", "pending");
	};
	return (
		<View className="flex-1">
			<View className="flex-1 gap-5 px-4" accessibilityElementsHidden={sheet}>
				<View className="flex-row items-center gap-2 border-b border-border pb-3">
					<Image
						source={AGENT_ICONS[agent]}
						style={{ width: 22, height: 22 }}
					/>
					<Text className="flex-1 font-semibold">{label}</Text>
					<Text variant="muted">
						{scenario === "local" ? "Local host" : "Cloud workspace"}
					</Text>
				</View>
				<UserMessageBubble
					harness={agent}
					content={[{ type: "text", text: prompt }]}
				/>
				{step === "done" ? (
					<View className="gap-3">
						<View className="flex-row items-center gap-2">
							<Icon as={CheckCircle2} className="size-4 text-emerald-400" />
							<Text variant="muted">{label} resumed</Text>
						</View>
						<Text>Your branch is up to date with main.</Text>
						<Button
							variant="outline"
							onPress={() => {
								failedOnce.current = false;
								go("chat");
							}}
						>
							<Text>Reset demo</Text>
						</Button>
					</View>
				) : step === "terminal" ? (
					<View className="gap-4">
						<Text variant="muted">Terminal preview</Text>
						<Text className="font-mono text-sm">
							{loginCommand(
								"codex-acp",
								"CODEX_HOME='/profiles/work' codex login",
							)}
						</Text>
						<Button variant="outline" onPress={() => go("chat")}>
							<Text>Back to chat</Text>
						</Button>
					</View>
				) : (
					!dismissed &&
					(scenario === "local" ||
					scenario === "guest" ||
					scenario === "queued" ? (
						<View>
							<TurnFailureNotice
								kind="auth"
								label={label}
								cloudSignIn={
									scenario === "local"
										? undefined
										: scenario === "guest"
											? { by: "creator", name: null }
											: { by: "viewer", state: "needed" }
								}
								onDismiss={() => setDismissed(true)}
								onSignIn={() => go("terminal")}
								onContinue={
									scenario === "queued" ? undefined : () => void resume(false)
								}
							/>
						</View>
					) : (
						<Alert icon={KeyRound} className="pb-4">
							<AlertTitle className="text-base font-semibold">
								Sign in to {label}
							</AlertTitle>
							<AlertDescription>
								{managed
									? "Reconnect your managed account to resume this message."
									: fallback[scenario]}
							</AlertDescription>
							<View className="mt-2 flex-row gap-2">
								{managed && (
									<Button onPress={() => go("start")}>
										<Text>Sign in</Text>
									</Button>
								)}
								<Button variant="secondary" onPress={() => void resume(false)}>
									<Text>Continue</Text>
								</Button>
							</View>
						</Alert>
					))
				)}
				<View className="flex-1" />
				<SystemLine>Storybook preview · No live accounts</SystemLine>
			</View>
			{sheet && (
				<View
					className="absolute inset-0 justify-end bg-black/60"
					accessibilityViewIsModal
				>
					<ScrollView
						className="max-h-full grow-0 rounded-t-3xl border border-border bg-card"
						contentContainerClassName="gap-4 p-5 pb-6"
					>
						<View className="flex-row items-center gap-3">
							<Image
								source={AGENT_ICONS[agent]}
								style={{ width: 30, height: 30 }}
							/>
							<Text className="flex-1 text-xl font-semibold">
								{step === "failed" ? "Signed in to" : "Sign in to"} {label}
							</Text>
							{!busy && (
								<Button
									variant="secondary"
									size="icon"
									className="rounded-full"
									accessibilityLabel="Close"
									onPress={() => go("chat")}
								>
									<Icon as={X} className="size-4 text-foreground" />
								</Button>
							)}
						</View>
						{step === "start" && (
							<>
								<View className="flex-row gap-3 rounded-xl bg-muted p-4">
									<Icon as={Cloud} className="size-5 text-muted-foreground" />
									<View className="flex-1 gap-1">
										<Text className="font-medium">Managed account</Text>
										<Text variant="muted">
											{agent === "claude"
												? "Use a Claude setup token across hosts and cloud workspaces."
												: "Use your ChatGPT plan across hosts and cloud workspaces."}{" "}
											{label} will resume this message after you sign in.
										</Text>
									</View>
								</View>
								{error && (
									<Text className="text-sm text-destructive">{error}</Text>
								)}
								{agent === "claude" ? (
									<>
										<Text variant="muted">
											Run this command in a terminal, then paste the token it
											prints.
										</Text>
										<Text className="rounded-xl bg-muted p-3 font-mono">
											claude setup-token
										</Text>
										<Text variant="muted">This preview uses a demo token.</Text>
										<Button
											className="h-12 rounded-xl"
											onPress={() => {
												trace("active.agentRouter.addClaudeToken");
												void resume(true);
											}}
										>
											<Text>Use demo token</Text>
										</Button>
									</>
								) : (
									<>
										<Button className="h-12 rounded-xl" onPress={start}>
											<Text>Open ChatGPT to sign in</Text>
											<Icon
												as={ArrowUpRight}
												className="size-4 text-primary-foreground"
											/>
										</Button>
										<Text variant="muted">
											First time? Enable device code sign-in in ChatGPT security
											settings.
										</Text>
									</>
								)}
								<Button variant="ghost" onPress={() => go("key")}>
									<Text>Use an API key instead</Text>
								</Button>
							</>
						)}
						{step === "code" && (
							<>
								<Text variant="muted">
									Enter this code in ChatGPT, then return here. Codex will
									continue automatically.
								</Text>
								<Text className="rounded-xl bg-muted py-4 text-center font-mono text-3xl font-semibold tracking-widest">
									DEMO-ONLY
								</Text>
								<View className="flex-row items-center justify-center gap-2">
									<ActivityIndicator />
									<Text variant="muted">Waiting for approval</Text>
								</View>
								<View className="flex-row gap-2">
									<Button variant="outline" onPress={() => go("start")}>
										<Text>Back</Text>
									</Button>
									<Button
										className="flex-1"
										onPress={() => {
											trace("copy code and open verification page (simulated)");
											setCopied(true);
										}}
									>
										<Text>
											{copied ? "Demo code copied" : "Copy code and open"}
										</Text>
										<Icon
											as={ArrowUpRight}
											className="size-4 text-primary-foreground"
										/>
									</Button>
								</View>
								<View className="gap-2 border-t border-border pt-3">
									<Text className="text-xs text-muted-foreground">
										Storybook · Simulate ChatGPT
									</Text>
									<View className="flex-row gap-2">
										<Button
											className="flex-1"
											variant="secondary"
											onPress={() => {
												trace("active.agentRouter.pollChatgptSignIn", "done");
												void resume(true);
											}}
										>
											<Text>Approve</Text>
										</Button>
										<Button
											className="flex-1"
											variant="secondary"
											onPress={() => {
												go("start");
												setError("The code expired. Start again.");
											}}
										>
											<Text>Expire code</Text>
										</Button>
									</View>
								</View>
							</>
						)}
						{step === "key" && (
							<>
								<Text variant="muted">
									This preview uses a fake{" "}
									{agent === "claude" ? "Anthropic" : "OpenAI"} API key.
								</Text>
								<Button
									onPress={() => {
										trace("active.agentRouter.addApiKey", agent);
										void resume(true);
									}}
								>
									<Text>Use demo key</Text>
								</Button>
								<Button variant="ghost" onPress={() => go("start")}>
									<Text>Back</Text>
								</Button>
							</>
						)}
						{busy && (
							<View className="flex-row items-center justify-center gap-2 py-8">
								<ActivityIndicator />
								<Text>
									{step === "refreshing" ? (
										"Refreshing workspace accounts…"
									) : (
										<>Restarting {label}…</>
									)}
								</Text>
							</View>
						)}
						{step === "failed" && (
							<>
								<Text variant="muted">
									{label} didn’t restart. Your sign-in was saved.
								</Text>
								<Button onPress={() => void resume(false)}>
									<Text>Retry restart</Text>
								</Button>
							</>
						)}
					</ScrollView>
				</View>
			)}
		</View>
	);
}

const meta = {
	title: "workspace/ManagedAgentSignIn",
	component: ManagedAgentSignIn,
	render: (args) => <ManagedAgentSignIn key={args.scenario} {...args} />,
	parameters: { fullBleed: true, ownsScroll: true },
} satisfies Meta<typeof ManagedAgentSignIn>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ClaudeCloudOwner: Story = { args: { scenario: "claude" } };
export const CloudOwner: Story = { args: { scenario: "owner" } };
export const RestartFailed: Story = { args: { scenario: "restart" } };
export const RefreshFailed: Story = { args: { scenario: "refresh" } };
export const PendingWork: Story = { args: { scenario: "queued" } };
export const SharedWorkspace: Story = { args: { scenario: "guest" } };
export const ManualSignIn: Story = { args: { scenario: "manual" } };
export const HostUnavailable: Story = { args: { scenario: "offline" } };
export const LocalProfile: Story = { args: { scenario: "local" } };
