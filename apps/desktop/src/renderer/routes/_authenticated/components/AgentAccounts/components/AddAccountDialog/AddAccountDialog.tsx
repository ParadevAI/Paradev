import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { RadioGroup, RadioGroupItem } from "@superset/ui/radio-group";
import { toast } from "@superset/ui/sonner";
import { useEffect, useId, useRef, useState } from "react";
import {
	LuArrowLeft,
	LuCheck,
	LuCopy,
	LuLoaderCircle,
	LuTerminal,
} from "react-icons/lu";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { ChatgptSignIn } from "renderer/routes/_authenticated/components/CloudAuthDialog";
import { CommandTerminal } from "renderer/routes/_authenticated/components/CommandTerminal";
import {
	isConfigured,
	type useAgentCredential,
} from "renderer/routes/_authenticated/hooks/useAgentCredential";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import type { UsageLogins } from "../../hooks/useHostUsageLogins";
import { useHostUsageLogins } from "../../hooks/useHostUsageLogins";
import { useSetDefaultUsageAccount } from "../../hooks/useSetDefaultUsageAccount";
import { addAccountCommand } from "../../utils/addAccountCommand";
import type { AccountCredentialKind } from "../../utils/apiBilling";
import { extractSetupToken } from "../../utils/extractSetupToken";
import {
	type FoundLogin,
	findCompletedLogin,
} from "../../utils/findCompletedLogin";
import { switchSignInCommand } from "../../utils/switchSignInCommand";
import type { ManagedAgent } from "../../utils/visibleQuotaAgents";

type Agent = ManagedAgent;

const AGENT_LABELS: Record<Agent, string> = {
	claude: "Claude Code",
	codex: "Codex",
};

/** The login being re-signed by "Switch sign-in": a profile dir, or the
 * system default when selection is null. */
export interface SwitchSignInTarget {
	agent: Agent;
	credentialKind: AccountCredentialKind;
	selection: string | null;
	/** Display name for the dialog copy ("~/.claude-2", an email, …). */
	label: string;
}

const SETUP_TOKEN_COMMAND = "claude setup-token";

/** Cloud workspaces' credential for this agent. A Claude setup token is
 * saved there too, so an added account works on this machine and in cloud. */
export interface CloudAccountOption {
	credential: ReturnType<typeof useAgentCredential>;
	/** Opened to set up cloud workspaces, not to add a local account. */
	only?: boolean;
	onMoreOptions?: () => void;
}

function slugify(name: string): string {
	return (
		name
			.toLowerCase()
			.replace(/[^a-z0-9-]+/g, "-")
			.replace(/^-+|-+$/g, "") || "work"
	);
}

interface AddAccountDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	hostUrl: string | null;
	/** Agent being added; the per-agent Add buttons preselect it. */
	agent: Agent;
	/** Called once when the new sign-in is detected, to refresh quota. */
	onAccountAdded: () => void;
	/** Called after "Use for new agents" makes the added account the default;
	 * the owner toasts, or offers to restart running agents onto it. */
	onDefaultSwitched: (agent: Agent, accountLabel: string) => void;
	/** When set, the dialog re-signs this existing login instead of adding a
	 * separate profile. */
	switchTarget?: SwitchSignInTarget | null;
	cloud?: CloudAccountOption | null;
}

/**
 * Two credential-free sign-in flows: adding another agent account as a
 * separate profile dir, or re-signing an existing login (a profile, or the
 * system default). Either way the user runs the agent's own login in a
 * terminal and we only watch local state for the result — Superset never
 * handles the credentials (see usage/default-account.ts). A new profile can
 * be a subscription (quota shows here) or API-billed (pay per token through
 * the provider's console; the key stays inside the CLI).
 */
export function AddAccountDialog({
	open,
	onOpenChange,
	hostUrl,
	agent: addAgent,
	onAccountAdded,
	onDefaultSwitched,
	switchTarget = null,
	cloud: cloudOption = null,
}: AddAccountDialogProps) {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const canRunLocally = !!hostUrl && hostUrl === activeHostUrl;
	const [terminalAttempt, setTerminalAttempt] = useState(0);
	const [terminalRunning, setTerminalRunning] = useState(false);
	const [commandSucceeded, setCommandSucceeded] = useState(false);
	const agent = switchTarget?.agent ?? addAgent;
	const billingId = useId();
	const nameId = useId();
	const [name, setName] = useState("work");
	const [credentialKind, setCredentialKind] =
		useState<AccountCredentialKind>("subscription");
	const [copied, setCopied] = useState(false);
	const [found, setFound] = useState<FoundLogin | null>(null);
	const baselineRef = useRef<UsageLogins | null>(null);
	const [apiKey, setApiKey] = useState("");
	const [cloudSaving, setCloudSaving] = useState(false);
	const [cloudError, setCloudError] = useState<string | null>(null);
	const usesSetupToken =
		agent === "claude" && credentialKind === "subscription" && !switchTarget;
	const cloud =
		cloudOption?.only && !switchTarget && !usesSetupToken ? cloudOption : null;
	const replacesCloudLabel =
		usesSetupToken && cloudOption && isConfigured(cloudOption.credential.state)
			? (cloudOption.credential.accountLabel ?? AGENT_LABELS[agent])
			: null;
	const slug = slugify(name);

	const loginsQuery = useHostUsageLogins(
		hostUrl,
		open && !found && !cloud && !usesSetupToken,
	);
	const setDefault = useSetDefaultUsageAccount(hostUrl);

	// The first poll result after opening is the baseline; anything beyond it
	// is the sign-in we are waiting for.
	useEffect(() => {
		if (!open) {
			baselineRef.current = null;
			setFound(null);
			setCopied(false);
			setTerminalAttempt(0);
			setTerminalRunning(false);
			setCommandSucceeded(false);
			setCredentialKind("subscription");
			setApiKey("");
			setCloudSaving(false);
			setCloudError(null);
			return;
		}
		if (cloud || usesSetupToken) return;
		const logins = loginsQuery.data;
		if (!logins) return;
		if (!baselineRef.current) {
			baselineRef.current = logins;
			return;
		}
		if (found || (terminalAttempt > 0 && !commandSucceeded)) return;

		const provisionProfile = (selection: string) => {
			// Shares the default account's skills, plugins, MCP servers, and
			// settings into the new profile dir — a bare login there would boot
			// the CLI on an empty install (and, for Claude, into the first-boot
			// wizard).
			if (!hostUrl) return;
			void getHostServiceClientByUrl(hostUrl)
				.usage.prepareAccount.mutate({ agent, selection })
				.catch(() => {});
		};

		const selection = switchTarget
			? switchTarget.selection
			: `${logins.homeDir}/.${agent}-${slug}`;
		const fresh = findCompletedLogin({
			agent,
			credentialKind: switchTarget?.credentialKind ?? credentialKind,
			selection,
			baseline: baselineRef.current,
			current: logins,
			commandSucceeded,
		});
		if (fresh) {
			setFound(fresh);
			onAccountAdded();
			if (fresh.selection) provisionProfile(fresh.selection);
		}
	}, [
		open,
		loginsQuery.data,
		agent,
		credentialKind,
		switchTarget,
		found,
		onAccountAdded,
		hostUrl,
		terminalAttempt,
		commandSucceeded,
		slug,
		cloud,
		usesSetupToken,
	]);

	const saveToCloud = async (
		kind: "subscription" | "api_key",
		value: string,
	) => {
		if (!cloud) return;
		setCloudSaving(true);
		setCloudError(null);
		try {
			await cloud.credential.save({ kind, value });
			setFound({
				label: AGENT_LABELS[agent],
				selection: null,
				credentialKind: kind,
			});
		} catch (error) {
			setCloudError(errorMessage(error));
		} finally {
			setCloudSaving(false);
		}
	};

	const saveTokenAccount = async (token: string) => {
		if (!hostUrl) return;
		setCloudSaving(true);
		setCloudError(null);
		const label = name.trim() || AGENT_LABELS[agent];
		const client = getHostServiceClientByUrl(hostUrl);
		try {
			await client.agentRouter.addClaudeToken.mutate({ token, label });
			onAccountAdded();
			setFound({ label, selection: null, credentialKind: "subscription" });
			setCloudSaving(false);
			return;
		} catch (error) {
			toast.error(
				t({
					message: `Paradev's router could not save it, so it is added on this machine only: ${errorMessage(error)}`,
				}),
			);
		}
		try {
			const { selection } = await client.usage.addTokenAccount.mutate({
				agent: "claude",
				name: slug,
				label,
				token,
			});
			onAccountAdded();
			await saveCloudFallback(token, label);
			setFound({ label, selection, credentialKind: "subscription" });
		} catch (error) {
			setCloudError(errorMessage(error));
		} finally {
			setCloudSaving(false);
		}
	};

	const saveCloudFallback = async (token: string, label: string) => {
		if (!cloudOption) return;
		try {
			await cloudOption.credential.save({
				kind: "subscription",
				value: token,
				accountLabel: label,
			});
		} catch (error) {
			const reason = errorMessage(error);
			toast.error(
				t({
					message: `Cloud workspaces can't use it yet: ${reason}`,
				}),
			);
		}
	};

	const handleSetupTokenExit = (exitCode: number | null, screen: string) => {
		setTerminalRunning(false);
		const token = extractSetupToken(screen);
		if (exitCode === 0 && token) {
			setCommandSucceeded(true);
			void saveTokenAccount(token);
			return;
		}
		setCommandSucceeded(false);
		setCloudError(t({ message: "No token found. Try again." }));
	};

	const cloudKind = cloud ? credentialKind : null;
	const usesTerminal = !cloud;

	const command = usesSetupToken
		? SETUP_TOKEN_COMMAND
		: switchTarget
			? switchSignInCommand(switchTarget)
			: addAccountCommand(agent, slug, credentialKind);
	// Codex's API login takes the key at a terminal prompt; every other flow
	// finishes in the browser.
	const promptsForKey =
		(switchTarget?.credentialKind ?? credentialKind) === "api_key" &&
		agent === "codex";

	const copyCommand = () => {
		void navigator.clipboard.writeText(command).then(() => {
			setCopied(true);
			setTimeout(() => setCopied(false), 2_000);
		});
	};

	const switchDescription = switchTarget
		? switchTarget.selection === null
			? t({
					message: `Sign the system-default ${AGENT_LABELS[switchTarget.agent]} login into a different account. It replaces the current default sign-in on this machine; profiles and running agents are unaffected.`,
				})
			: t({
					message: `Sign the ${switchTarget.label} profile into a different account. Other profiles, the system default, and running agents are unaffected.`,
				})
		: null;

	const loginStatus = (
		<output className="min-w-0 text-xs text-muted-foreground">
			{(!canRunLocally ||
				terminalRunning ||
				(commandSucceeded && !usesSetupToken)) && (
				<span className="flex items-center gap-2">
					<SpinningIcon
						icon={LuLoaderCircle}
						className="size-3.5 shrink-0 animate-spin"
					/>
					<Trans>Waiting for sign-in…</Trans>
				</span>
			)}
			{terminalAttempt > 0 &&
				!terminalRunning &&
				!commandSucceeded &&
				!cloudError && <Trans>Sign-in failed</Trans>}
			{cloudSaving && (
				<span className="flex items-center gap-2">
					<SpinningIcon
						icon={LuLoaderCircle}
						className="size-3.5 shrink-0 animate-spin"
					/>
					<Trans>Saving…</Trans>
				</span>
			)}
			{cloudError && <span role="alert">{cloudError}</span>}
			{loginsQuery.isError && (
				<span role="alert">{errorMessage(loginsQuery.error)}</span>
			)}
		</output>
	);

	const commandDetails = (
		<div className="mt-2 flex flex-col gap-1">
			<span
				className={canRunLocally ? "hidden" : "text-xs text-muted-foreground"}
			>
				{promptsForKey ? (
					<Trans>
						Run in a terminal on this host; paste your key when asked:
					</Trans>
				) : (
					<Trans>Run in a terminal on this host:</Trans>
				)}
			</span>
			<div className="flex items-start gap-1.5 rounded-md border bg-muted/40 py-2 pr-1.5 pl-2.5">
				<span
					aria-hidden
					className="select-none font-mono text-xs leading-5 text-muted-foreground"
				>
					$
				</span>
				<code className="min-w-0 flex-1 whitespace-pre-wrap break-all font-mono text-xs leading-5">
					{command}
				</code>
				<Button
					variant="ghost"
					size="icon"
					className="size-6 shrink-0"
					onClick={copyCommand}
					aria-label={t({ message: "Copy command" })}
				>
					{copied ? (
						<LuCheck className="size-3 text-green-500" />
					) : (
						<LuCopy className="size-3" />
					)}
				</Button>
			</div>
		</div>
	);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
				{terminalAttempt > 0 && !switchTarget && !found && (
					<Button
						variant="ghost"
						size="sm"
						className="-ml-2 -mt-1 w-fit text-muted-foreground"
						onClick={() => {
							baselineRef.current = loginsQuery.data ?? null;
							setTerminalAttempt(0);
							setTerminalRunning(false);
							setCommandSucceeded(false);
						}}
					>
						<LuArrowLeft className="size-3.5" />
						<Trans>Back</Trans>
					</Button>
				)}
				<DialogHeader>
					<DialogTitle>
						{cloudOption?.only ? (
							<Trans>Add {AGENT_LABELS[agent]} account for cloud</Trans>
						) : switchTarget ? (
							<Trans>Switch sign-in</Trans>
						) : (
							<Trans>Add {AGENT_LABELS[agent]} account</Trans>
						)}
					</DialogTitle>
					<DialogDescription
						className={terminalAttempt > 0 ? "sr-only" : undefined}
					>
						{cloud ? (
							<Trans>
								Cloud workspaces can't use the sign-in on this machine, so they
								get their own.
							</Trans>
						) : usesSetupToken && cloudOption ? (
							<Trans>Works on this machine and in cloud workspaces.</Trans>
						) : (
							(switchDescription ??
							(credentialKind === "api_key" ? (
								<Trans>
									A separate pay-per-token profile. The key stays in the{" "}
									{AGENT_LABELS[agent]} CLI.
								</Trans>
							) : (
								<Trans>
									A separate profile that shares your skills, plugins, MCP
									servers, and settings.
								</Trans>
							)))
						)}
					</DialogDescription>
				</DialogHeader>

				{found ? (
					<div className="flex min-w-0 flex-col gap-3">
						<div className="rounded-md border bg-card/40 p-3 text-sm">
							<span className="font-medium">{found.label}</span>{" "}
							{cloud ? (
								<Trans>is set up for cloud workspaces.</Trans>
							) : switchTarget ? (
								<Trans>is now signed in here.</Trans>
							) : (
								<Trans>is signed in.</Trans>
							)}
						</div>
						<div className="flex justify-end gap-2">
							<Button variant="ghost" onClick={() => onOpenChange(false)}>
								<Trans>Done</Trans>
							</Button>
							{!switchTarget && found.selection !== null && (
								<Button
									disabled={setDefault.isPending}
									onClick={() => {
										setDefault.mutate(
											{ agent, selection: found.selection },
											{
												onSuccess: () => {
													onDefaultSwitched(agent, found.label);
													onOpenChange(false);
												},
												onError: (error) => toast.error(errorMessage(error)),
											},
										);
									}}
								>
									<Trans>Use for new agents</Trans>
								</Button>
							)}
						</div>
					</div>
				) : (
					<div className="flex min-w-0 flex-col gap-3">
						{!switchTarget && terminalAttempt === 0 && (
							<div className="flex flex-col gap-4 py-2">
								{!cloud && (
									<div className="flex items-center gap-2">
										<label
											htmlFor={nameId}
											className="w-24 shrink-0 text-sm text-muted-foreground"
										>
											{usesSetupToken ? (
												<Trans>Name</Trans>
											) : (
												<Trans>Profile name</Trans>
											)}
										</label>
										<Input
											id={nameId}
											value={name}
											onChange={(event) => setName(event.target.value)}
											className="h-9 min-w-0 flex-1 text-sm"
											placeholder="work"
										/>
									</div>
								)}
								<div className="flex items-center gap-2">
									<span className="w-24 shrink-0 text-sm text-muted-foreground">
										<Trans>Billing</Trans>
									</span>
									<RadioGroup
										value={credentialKind}
										onValueChange={(value) =>
											setCredentialKind(value as AccountCredentialKind)
										}
										className="flex items-center gap-4"
									>
										<label
											htmlFor={`${billingId}-subscription`}
											className="flex cursor-pointer items-center gap-2 text-sm"
										>
											<RadioGroupItem
												id={`${billingId}-subscription`}
												value="subscription"
												className="size-3.5"
											/>
											<Trans>Subscription</Trans>
										</label>
										<label
											htmlFor={`${billingId}-api_key`}
											className="flex cursor-pointer items-center gap-2 text-sm"
										>
											<RadioGroupItem
												id={`${billingId}-api_key`}
												value="api_key"
												className="size-3.5"
											/>
											<Trans>API key</Trans>
										</label>
									</RadioGroup>
								</div>
								{cloudKind === "api_key" && (
									<div className="flex items-center gap-2">
										<span className="w-24 shrink-0" />
										<Input
											type="password"
											autoComplete="off"
											value={apiKey}
											onChange={(event) => setApiKey(event.target.value)}
											className="h-9 min-w-0 flex-1 font-mono text-sm"
											placeholder={
												agent === "claude"
													? "ANTHROPIC_API_KEY"
													: "OPENAI_API_KEY"
											}
										/>
									</div>
								)}
								{replacesCloudLabel && (
									<p className="text-xs text-muted-foreground">
										<Trans>
											This replaces {replacesCloudLabel} in cloud workspaces.
										</Trans>
									</p>
								)}
							</div>
						)}

						{!canRunLocally && usesTerminal && commandDetails}

						{cloud &&
							cloudKind === "subscription" &&
							agent === "codex" &&
							terminalAttempt > 0 && (
								<div className="rounded-lg border p-3">
									<ChatgptSignIn
										plan="personal"
										onConnected={(accountLabel) => {
											void cloud.credential.signedIn();
											setFound({
												label: accountLabel ?? AGENT_LABELS[agent],
												selection: null,
												credentialKind,
											});
										}}
									/>
								</div>
							)}
						{usesTerminal && canRunLocally && open && terminalAttempt > 0 && (
							<div className="min-w-0 overflow-hidden rounded-lg border">
								<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-muted/30 px-3 py-2.5">
									<div className="flex min-w-0 items-center gap-2 text-xs">
										<LuTerminal className="size-3.5 shrink-0 text-muted-foreground" />
										<span className="truncate font-medium">
											{switchTarget?.label ?? name}
										</span>
										<span className="shrink-0 text-muted-foreground">
											{(switchTarget?.credentialKind ?? credentialKind) ===
											"api_key" ? (
												<Trans>API key</Trans>
											) : (
												<Trans>Subscription</Trans>
											)}
										</span>
									</div>
									{loginStatus}
								</div>
								<div className="h-[220px] p-3">
									<CommandTerminal
										key={terminalAttempt}
										command={command}
										onExit={(exitCode, screen) => {
											if (usesSetupToken) {
												handleSetupTokenExit(exitCode, screen);
												return;
											}
											setTerminalRunning(false);
											setCommandSucceeded(exitCode === 0);
											void loginsQuery.refetch();
										}}
									/>
								</div>
							</div>
						)}
						{terminalAttempt === 0 &&
							(cloud
								? cloudSaving || !!cloudError
								: !canRunLocally || loginsQuery.isError) &&
							loginStatus}
						<div className="flex items-center justify-end gap-3 pt-1">
							{cloud?.onMoreOptions && terminalAttempt === 0 && (
								<Button
									variant="link"
									size="sm"
									className="mr-auto px-0 text-muted-foreground"
									onClick={cloud.onMoreOptions}
								>
									<Trans>Other providers…</Trans>
								</Button>
							)}
							<div className="flex shrink-0 items-center gap-2">
								{usesTerminal && canRunLocally && terminalAttempt > 0 && (
									<Popover>
										<PopoverTrigger asChild>
											<Button
												variant="ghost"
												size="icon"
												className="size-8 text-muted-foreground"
												aria-label={t({ message: "Command" })}
												title={t({ message: "Command" })}
											>
												<LuTerminal className="size-4" />
											</Button>
										</PopoverTrigger>
										<PopoverContent
											side="top"
											align="end"
											className="w-[min(32rem,calc(100vw-3rem))] p-3"
										>
											<div className="text-xs font-medium">
												<Trans>Command</Trans>
											</div>
											{commandDetails}
										</PopoverContent>
									</Popover>
								)}
								<Button
									variant="ghost"
									size="sm"
									onClick={() => onOpenChange(false)}
								>
									<Trans>Cancel</Trans>
								</Button>
								{cloudKind === "api_key" ? (
									<Button
										size="sm"
										disabled={!apiKey.trim() || cloudSaving}
										onClick={() => void saveToCloud("api_key", apiKey.trim())}
									>
										<Trans>Save</Trans>
									</Button>
								) : (
									(cloud ? !usesTerminal || canRunLocally : canRunLocally) &&
									!terminalRunning &&
									!cloudSaving && (
										<Button
											size="sm"
											disabled={!cloud && !usesSetupToken && !loginsQuery.data}
											onClick={() => {
												setCloudError(null);
												setCommandSucceeded(false);
												setTerminalRunning(true);
												setTerminalAttempt((attempt) => attempt + 1);
											}}
										>
											{terminalAttempt > 0 ? (
												<Trans>Try again</Trans>
											) : (
												<Trans>Sign in</Trans>
											)}
										</Button>
									)
								)}
							</div>
						</div>
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}
