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
import { useEffect, useId, useRef, useState } from "react";
import {
	LuArrowLeft,
	LuCheck,
	LuCopy,
	LuLoaderCircle,
	LuTerminal,
} from "react-icons/lu";
import { useTerminalAppearance } from "renderer/hooks/useTerminalAppearance";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { CommandTerminal } from "renderer/routes/_authenticated/components/CommandTerminal";
import {
	extractSetupToken,
	SETUP_TOKEN_COMMAND,
} from "renderer/routes/_authenticated/utils/extractSetupToken";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import { z } from "zod";
import type { UsageLogins } from "../../hooks/useHostUsageLogins";
import { useHostUsageLogins } from "../../hooks/useHostUsageLogins";
import type { AccountCredentialKind } from "../../utils/apiBilling";
import { findCompletedLogin } from "../../utils/findCompletedLogin";
import { switchSignInCommand } from "../../utils/switchSignInCommand";
import type { ManagedAgent } from "../../utils/visibleQuotaAgents";

/** The login being re-signed by "Switch sign-in": a profile dir, or the
 * system default when selection is null. */
export interface SwitchSignInTarget {
	credentialKind: AccountCredentialKind;
	selection: string | null;
	/** Display name for the dialog copy ("~/.claude-2", an email, …). */
	label: string;
}

interface AddAccountDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	hostUrl: string | null;
	agent: ManagedAgent;
	/** Called once when the new sign-in is detected, to refresh quota. */
	onAccountAdded: () => void;
	/** When set, the dialog re-signs this existing login instead of adding a
	 * Claude subscription. */
	switchTarget?: SwitchSignInTarget | null;
	defaultName?: string;
	cloudEnabled: boolean;
}

export function AddAccountDialog({
	open,
	onOpenChange,
	hostUrl,
	agent,
	onAccountAdded,
	switchTarget = null,
	defaultName = "work",
	cloudEnabled,
}: AddAccountDialogProps) {
	const { t } = useLingui();
	const terminalAppearance = useTerminalAppearance();
	const [terminalAttempt, setTerminalAttempt] = useState(0);
	const [terminalRunning, setTerminalRunning] = useState(false);
	const [commandSucceeded, setCommandSucceeded] = useState(false);
	const nameId = useId();
	const emailId = useId();
	const [name, setName] = useState(defaultName);
	const [email, setEmail] = useState("");
	const trimmedEmail = email.trim();
	const emailInvalid =
		trimmedEmail !== "" && !z.email().safeParse(trimmedEmail).success;
	const [copied, setCopied] = useState(false);
	const [foundLabel, setFoundLabel] = useState<string | null>(null);
	const baselineRef = useRef<UsageLogins | null>(null);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	const loginsQuery = useHostUsageLogins(
		hostUrl,
		open && !foundLabel && !!switchTarget,
	);

	useEffect(() => {
		if (!open) return;
		setName(defaultName);
		setEmail("");
	}, [open, defaultName]);

	// The first poll result after opening is the baseline; anything beyond it
	// is the sign-in we are waiting for.
	useEffect(() => {
		if (!open) {
			baselineRef.current = null;
			setFoundLabel(null);
			setCopied(false);
			setTerminalAttempt(0);
			setTerminalRunning(false);
			setCommandSucceeded(false);
			setSaving(false);
			setSaveError(null);
			return;
		}
		if (!switchTarget) return;
		const logins = loginsQuery.data;
		if (!logins) return;
		if (!baselineRef.current) {
			baselineRef.current = logins;
			return;
		}
		if (foundLabel || (terminalAttempt > 0 && !commandSucceeded)) return;

		const provisionProfile = (selection: string) => {
			// Shares the default account's skills, plugins, MCP servers, and
			// settings into the profile dir — a bare login there would boot
			// the CLI on an empty install (and, for Claude, into the first-boot
			// wizard).
			if (!hostUrl) return;
			void getHostServiceClientByUrl(hostUrl)
				.usage.prepareAccount.mutate({ agent, selection })
				.catch(() => {});
		};

		const fresh = findCompletedLogin({
			agent,
			credentialKind: switchTarget.credentialKind,
			selection: switchTarget.selection,
			baseline: baselineRef.current,
			current: logins,
			commandSucceeded,
		});
		if (fresh) {
			setFoundLabel(fresh.label);
			onAccountAdded();
			if (fresh.selection) provisionProfile(fresh.selection);
		}
	}, [
		open,
		loginsQuery.data,
		agent,
		switchTarget,
		foundLabel,
		onAccountAdded,
		hostUrl,
		terminalAttempt,
		commandSucceeded,
	]);

	const saveTokenAccount = async (token: string) => {
		if (!hostUrl) return;
		setSaving(true);
		setSaveError(null);
		const label = name.trim() || QUOTA_AGENT_LABELS[agent];
		try {
			await getHostServiceClientByUrl(
				hostUrl,
			).agentRouter.addClaudeToken.mutate({
				token,
				label,
				email: trimmedEmail || null,
			});
			onAccountAdded();
			setFoundLabel(trimmedEmail || label);
		} catch (error) {
			setCommandSucceeded(false);
			setSaveError(errorMessage(error));
		} finally {
			setSaving(false);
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
		setSaveError(t({ message: "No token found. Try again." }));
	};

	const command = switchTarget
		? switchSignInCommand({ ...switchTarget, agent })
		: SETUP_TOKEN_COMMAND;

	const copyCommand = () => {
		void navigator.clipboard.writeText(command).then(() => {
			setCopied(true);
			setTimeout(() => setCopied(false), 2_000);
		});
	};

	const switchDescription = switchTarget
		? switchTarget.selection === null
			? t({
					message: `Sign the system-default ${QUOTA_AGENT_LABELS[agent]} login into a different account. It replaces the current default sign-in on this machine; profiles and running agents are unaffected.`,
				})
			: t({
					message: `Sign the ${switchTarget.label} profile into a different account. Other profiles, the system default, and running agents are unaffected.`,
				})
		: null;

	const loginStatus = (
		<output className="min-w-0 text-xs text-muted-foreground">
			{(terminalRunning || (commandSucceeded && switchTarget)) && (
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
				!saveError && <Trans>Sign-in failed</Trans>}
			{saving && (
				<span className="flex items-center gap-2">
					<SpinningIcon
						icon={LuLoaderCircle}
						className="size-3.5 shrink-0 animate-spin"
					/>
					<Trans>Saving…</Trans>
				</span>
			)}
			{saveError && <span role="alert">{saveError}</span>}
			{loginsQuery.isError && (
				<span role="alert">{errorMessage(loginsQuery.error)}</span>
			)}
		</output>
	);

	const commandDetails = (
		<div className="mt-2">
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
				{terminalAttempt > 0 && !switchTarget && !foundLabel && (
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
						{switchTarget ? (
							<Trans>Switch sign-in</Trans>
						) : (
							<Trans>Add {QUOTA_AGENT_LABELS[agent]} account</Trans>
						)}
					</DialogTitle>
					<DialogDescription
						className={terminalAttempt > 0 ? "sr-only" : undefined}
					>
						{switchDescription ??
							(cloudEnabled ? (
								<Trans>Works on this machine and in cloud workspaces.</Trans>
							) : (
								<Trans>Opens your browser. Uses your Claude plan.</Trans>
							))}
					</DialogDescription>
				</DialogHeader>

				{foundLabel ? (
					<div className="flex min-w-0 flex-col gap-3">
						<div className="rounded-md border bg-card/40 p-3 text-sm">
							<span className="font-medium">{foundLabel}</span>{" "}
							{switchTarget ? (
								<Trans>is now signed in here.</Trans>
							) : (
								<Trans>is signed in.</Trans>
							)}
						</div>
						<div className="flex justify-end gap-2">
							<Button variant="ghost" onClick={() => onOpenChange(false)}>
								<Trans>Done</Trans>
							</Button>
						</div>
					</div>
				) : (
					<div className="flex min-w-0 flex-col gap-3">
						{!switchTarget && terminalAttempt === 0 && (
							<div className="py-2">
								<div className="flex items-center gap-2">
									<label
										htmlFor={nameId}
										className="w-24 shrink-0 text-sm text-muted-foreground"
									>
										<Trans>Name</Trans>
									</label>
									<Input
										id={nameId}
										value={name}
										onChange={(event) => setName(event.target.value)}
										className="h-9 min-w-0 flex-1 text-sm"
										placeholder="work"
									/>
								</div>
								<div className="mt-2 flex items-center gap-2">
									<label
										htmlFor={emailId}
										className="w-24 shrink-0 text-sm text-muted-foreground"
									>
										<Trans>Email</Trans>
									</label>
									<Input
										id={emailId}
										type="email"
										value={email}
										onChange={(event) => setEmail(event.target.value)}
										aria-invalid={emailInvalid}
										className="h-9 min-w-0 flex-1 text-sm"
										placeholder="you@example.com"
									/>
								</div>
							</div>
						)}

						{open && terminalAttempt > 0 && (
							<div className="min-w-0 overflow-hidden rounded-lg border">
								<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-muted/30 px-3 py-2.5">
									<div className="flex min-w-0 items-center gap-2 text-xs">
										<LuTerminal className="size-3.5 shrink-0 text-muted-foreground" />
										<span className="truncate font-medium">
											{switchTarget?.label ?? name}
										</span>
										<span className="shrink-0 text-muted-foreground">
											{switchTarget?.credentialKind === "api_key" ? (
												<Trans>API key</Trans>
											) : (
												<Trans>Subscription</Trans>
											)}
										</span>
									</div>
									{loginStatus}
								</div>
								<div
									className="h-[220px] p-3"
									style={{ backgroundColor: terminalAppearance.background }}
								>
									<CommandTerminal
										key={terminalAttempt}
										command={command}
										onExit={(exitCode, screen) => {
											if (!switchTarget) {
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
						{terminalAttempt === 0 && loginsQuery.isError && loginStatus}
						<div className="flex items-center justify-end gap-3 pt-1">
							<div className="flex shrink-0 items-center gap-2">
								{terminalAttempt > 0 && (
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
								{!terminalRunning && !saving && (
									<Button
										size="sm"
										disabled={
											!hostUrl ||
											(!!switchTarget && !loginsQuery.data) ||
											(!switchTarget && emailInvalid)
										}
										onClick={() => {
											setSaveError(null);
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
								)}
							</div>
						</div>
					</div>
				)}
			</DialogContent>
		</Dialog>
	);
}
