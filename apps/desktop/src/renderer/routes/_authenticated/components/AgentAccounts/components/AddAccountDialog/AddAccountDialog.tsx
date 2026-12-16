import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@superset/ui/sheet";
import { toast } from "@superset/ui/sonner";
import { TRPCClientError } from "@trpc/client";
import { useEffect, useId, useRef, useState } from "react";
import {
	LuArrowLeft,
	LuCheck,
	LuCopy,
	LuLoaderCircle,
	LuTerminal,
} from "react-icons/lu";
import { useTerminalAppearance } from "renderer/hooks/useTerminalAppearance";
import { quoteShellToken } from "renderer/lib/argv";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { CommandTerminal } from "renderer/routes/_authenticated/components/CommandTerminal";
import {
	extractSetupToken,
	SETUP_TOKEN_COMMAND,
} from "renderer/routes/_authenticated/utils/extractSetupToken";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";
import type { UsageLogins } from "../../hooks/useHostUsageLogins";
import { useHostUsageLogins } from "../../hooks/useHostUsageLogins";
import type { AccountCredentialKind } from "../../utils/apiBilling";
import { findCompletedLogin } from "../../utils/findCompletedLogin";
import { newProfileDir } from "../../utils/newProfileDir";
import { saveClaudeToken } from "../../utils/saveClaudeToken";
import { switchSignInCommand } from "../../utils/switchSignInCommand";
import type { ManagedAgent } from "../../utils/visibleQuotaAgents";
import type { AddAccountMethod } from "../AddAccountSheet";
import { type StorageChoice, TokenStorage } from "../TokenStorage";

/** The login being re-signed by "Switch sign-in": a profile dir, or the
 * system default when selection is null. */
export interface SwitchSignInTarget {
	credentialKind: AccountCredentialKind;
	selection: string | null;
	/** Display name for the dialog copy ("~/.claude-2", an email, …). */
	label: string;
	managed: boolean;
	reconnecting: boolean;
	isDefault?: boolean;
	localSetupToken?: boolean;
}

interface AddAccountDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	hostUrl: string | null;
	agent: ManagedAgent;
	/** Called once when the new sign-in is detected, to refresh quota. */
	onAccountAdded: (storage?: StorageChoice, newDefaultLabel?: string) => void;

	switchTarget?: SwitchSignInTarget | null;
	/** The choices made in the provider sheet, for a new account. */
	addMethod?: AddAccountMethod | null;
	/** Returns to the provider sheet that `addMethod` came from. */
	onBack?: () => void;
	firstAccount: boolean;
}

export function AddAccountDialog({
	open,
	onOpenChange,
	hostUrl,
	agent,
	onAccountAdded,
	switchTarget = null,
	addMethod = null,
	onBack,
	firstAccount,
}: AddAccountDialogProps) {
	const { t } = useLingui();
	const [storage, setStorage] = useState<StorageChoice>("local");
	const [replaceLogin, setReplaceLogin] = useState(false);
	const tokenFlow =
		agent === "claude" &&
		(switchTarget ?? addMethod)?.credentialKind !== "api_key" &&
		!replaceLogin;
	const [newProfile, setNewProfile] = useState<SwitchSignInTarget | null>(null);
	const loginTarget = tokenFlow ? null : (switchTarget ?? newProfile);
	const terminalAppearance = useTerminalAppearance();
	const [terminalAttempt, setTerminalAttempt] = useState(0);
	const [terminalRunning, setTerminalRunning] = useState(false);
	const [commandSucceeded, setCommandSucceeded] = useState(false);
	const nameId = useId();
	const [name, setName] = useState("");
	const [copied, setCopied] = useState(false);
	const [foundLabel, setFoundLabel] = useState<string | null>(null);
	const baselineRef = useRef<UsageLogins | null>(null);
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	const loginsQuery = useHostUsageLogins(
		hostUrl,
		open && !foundLabel && !tokenFlow,
	);
	const logins = loginsQuery.data;

	useEffect(() => {
		if (!open) {
			setNewProfile(null);
			return;
		}
		if (tokenFlow || switchTarget || newProfile || !logins) return;
		const selection = newProfileDir(agent, logins);
		setNewProfile({
			credentialKind: addMethod?.credentialKind ?? "subscription",
			selection,
			label: selection.replace(logins.homeDir, "~"),
			managed: false,
			reconnecting: false,
		});
	}, [open, tokenFlow, switchTarget, newProfile, logins, agent, addMethod]);

	const firstAtOpen = useRef(false);
	useEffect(() => {
		if (!open) firstAtOpen.current = false;
		else if (firstAccount) firstAtOpen.current = true;
	}, [open, firstAccount]);
	useEffect(() => {
		if (open) {
			setName(switchTarget?.label ?? addMethod?.name ?? "work");
			setStorage(
				switchTarget
					? switchTarget.managed
						? "managed"
						: "local"
					: (addMethod?.storage ?? "managed"),
			);
			setReplaceLogin(false);
		}
	}, [open, switchTarget, addMethod]);

	const fromSheet = !!addMethod && !switchTarget;
	const replacedProfile =
		switchTarget?.localSetupToken && storage === "local"
			? switchTarget.selection
			: null;
	const movesToManaged =
		storage === "managed" &&
		switchTarget?.reconnecting &&
		!switchTarget.managed &&
		switchTarget.selection !== null
			? switchTarget
			: null;
	const autoStarted = useRef(false);
	const canStart = tokenFlow || (!!loginTarget && !!logins);
	useEffect(() => {
		if (!open) {
			autoStarted.current = false;
			return;
		}
		if (autoStarted.current || switchTarget || !addMethod || !canStart) return;
		autoStarted.current = true;
		setTerminalRunning(true);
		setTerminalAttempt(1);
	}, [open, switchTarget, addMethod, canStart]);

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
		if (!loginTarget) return;
		if (!logins) return;
		if (!baselineRef.current) {
			baselineRef.current = logins;
			return;
		}
		if (foundLabel || (terminalAttempt > 0 && !commandSucceeded)) return;

		const finishProfile = async (selection: string) => {
			if (!hostUrl) return;
			const usage = getHostServiceClientByUrl(hostUrl).usage;
			if (firstAtOpen.current && !switchTarget) {
				await usage.quota.query({ forceRefresh: true });
				await usage.setDefaultAccount.mutate({ agent, selection });
			} else {
				await usage.prepareAccount.mutate({ agent, selection });
			}
		};

		const fresh = findCompletedLogin({
			agent,
			credentialKind: loginTarget.credentialKind,
			selection: loginTarget.selection,
			baseline: baselineRef.current,
			current: logins,
			commandSucceeded,
		});
		if (fresh) {
			setFoundLabel(fresh.label);
			const added = () => onAccountAdded(switchTarget ? undefined : "local");
			if (fresh.selection)
				void finishProfile(fresh.selection)
					.catch(() => {})
					.then(added);
			else added();
		}
	}, [
		open,
		logins,
		agent,
		loginTarget,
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
			const { movedDefault, defaultError, removeError } = await saveClaudeToken(
				{
					client: getHostServiceClientByUrl(hostUrl),
					token,
					label,
					storage,
					target: switchTarget,
					firstAccount,
				},
			);
			if (removeError)
				toast.error(
					t({
						message: `Could not remove the old ${switchTarget?.label} login. Remove it from the list.`,
					}),
					{ description: errorMessage(removeError) },
				);
			if (defaultError)
				toast.error(t({ message: `Could not make ${label} the default.` }), {
					description: errorMessage(defaultError),
				});
			onAccountAdded(storage, movedDefault ? label : undefined);
			setFoundLabel(label);
		} catch (error) {
			setCommandSucceeded(false);
			setSaveError(
				storage === "local" &&
					error instanceof TRPCClientError &&
					error.data?.code === "NOT_FOUND"
					? t({ message: "This host needs an update" })
					: errorMessage(error),
			);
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

	const command = loginTarget
		? `${newProfile && loginTarget.selection ? `mkdir -p ${quoteShellToken(loginTarget.selection)} && ` : ""}${switchSignInCommand({ ...loginTarget, agent })}`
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
			{(terminalRunning || (commandSucceeded && loginTarget)) && (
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
		<Sheet
			open={open}
			onOpenChange={(next) => {
				if (!saving) onOpenChange(next);
			}}
		>
			<SheetContent className="w-full overflow-y-auto p-5 sm:max-w-xl">
				{terminalAttempt > 0 &&
					(tokenFlow || fromSheet) &&
					!saving &&
					!foundLabel && (
						<Button
							variant="ghost"
							size="sm"
							className="-ml-2 -mt-1 w-fit text-muted-foreground"
							onClick={() => {
								if (fromSheet && onBack) {
									onOpenChange(false);
									onBack();
									return;
								}
								baselineRef.current = loginsQuery.data ?? null;
								setTerminalAttempt(0);
								setSaveError(null);
								setTerminalRunning(false);
								setCommandSucceeded(false);
							}}
						>
							<LuArrowLeft className="size-3.5" />
							<Trans>Back</Trans>
						</Button>
					)}
				<SheetHeader className="p-0 pr-6">
					<SheetTitle>
						{switchTarget ? (
							<Trans>Switch sign-in</Trans>
						) : (
							<Trans>Add {QUOTA_AGENT_LABELS[agent]} account</Trans>
						)}
					</SheetTitle>
					<SheetDescription
						className={terminalAttempt > 0 ? "sr-only" : undefined}
					>
						{tokenFlow ? (
							replacedProfile ? (
								<Trans>
									Replaces the token of this account. Running agents keep the
									old token until relaunched.
								</Trans>
							) : movesToManaged ? (
								<Trans>
									Moves {movesToManaged.label} to managed storage and deletes
									its local profile at {movesToManaged.selection}.
								</Trans>
							) : switchTarget &&
								!(switchTarget.reconnecting && storage === "managed") ? (
								<Trans>
									The new account becomes the default. Your previous sign-in
									stays available.
								</Trans>
							) : (
								<Trans>Opens your browser. Uses your Claude plan.</Trans>
							)
						) : (
							(switchDescription ?? (
								<Trans>
									Signs in a new profile on this host. Your other logins are
									unaffected.
								</Trans>
							))
						)}
					</SheetDescription>
				</SheetHeader>

				{foundLabel ? (
					<div className="flex min-w-0 flex-1 flex-col gap-3">
						<div className="rounded-md border bg-card/40 p-3 text-sm">
							<span className="font-medium">{foundLabel}</span>{" "}
							{switchTarget ? (
								<Trans>is now signed in here.</Trans>
							) : (
								<Trans>is signed in.</Trans>
							)}
						</div>
						<div className="mt-auto flex justify-end gap-2 border-t pt-4">
							<Button
								variant="ghost"
								disabled={saving}
								onClick={() => onOpenChange(false)}
							>
								<Trans>Done</Trans>
							</Button>
						</div>
					</div>
				) : (
					<div className="flex min-w-0 flex-1 flex-col gap-3">
						{tokenFlow && terminalAttempt === 0 && !fromSheet && (
							<div className="space-y-5 py-2">
								{(switchTarget || !addMethod) && (
									<TokenStorage value={storage} onChange={setStorage} />
								)}
								{commandDetails}

								<div className="flex items-center gap-2">
									<label
										htmlFor={nameId}
										className="w-24 shrink-0 text-sm text-muted-foreground"
									>
										<Trans>Name</Trans>
									</label>
									<Input
										id={nameId}
										maxLength={100}
										value={name}
										onChange={(event) => setName(event.target.value)}
										className="h-9 min-w-0 flex-1 text-sm"
										placeholder="work"
									/>
								</div>
							</div>
						)}

						{tokenFlow &&
							switchTarget &&
							!switchTarget.managed &&
							!switchTarget.localSetupToken &&
							terminalAttempt === 0 && (
								<Button
									variant="link"
									className="w-fit p-0 text-xs"
									onClick={() => setReplaceLogin(true)}
								>
									<Trans>Replace the CLI login instead</Trans>
								</Button>
							)}
						{open && terminalAttempt > 0 && (
							<div className="min-w-0 overflow-hidden rounded-lg border">
								<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-muted/30 px-3 py-2.5">
									<div className="flex min-w-0 items-center gap-2 text-xs">
										<LuTerminal className="size-3.5 shrink-0 text-muted-foreground" />
										<span className="truncate font-medium">
											{tokenFlow ? name : loginTarget?.label}
										</span>
										<span className="shrink-0 text-muted-foreground">
											{loginTarget?.credentialKind === "api_key" ? (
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
											if (tokenFlow) {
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
						<div className="mt-auto flex items-center justify-end gap-3 border-t pt-4">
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
									disabled={saving}
									onClick={() => onOpenChange(false)}
								>
									<Trans>Cancel</Trans>
								</Button>
								{!terminalRunning &&
									!saving &&
									!(fromSheet && terminalAttempt === 0) && (
										<Button
											size="sm"
											disabled={
												!hostUrl || (!tokenFlow && (!loginTarget || !logins))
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
			</SheetContent>
		</Sheet>
	);
}
