import { Trans, useLingui } from "@lingui/react/macro";
import type { PaneRegistry, WorkspaceStore } from "@superset/panes";
import { Button } from "@superset/ui/button";
import { useWorkspaceClient, workspaceTrpc } from "@superset/workspace-client";
import { AnimatePresence, motion } from "framer-motion";
import { InfoIcon } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTerminalAgentBindings } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useAgentConfigs } from "renderer/hooks/useAgentConfigs";
import { useTerminalAppearance } from "renderer/hooks/useTerminalAppearance";
import { useHotkey } from "renderer/hotkeys";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { terminalQueryColors } from "renderer/lib/terminal/terminal-query-colors";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import type { StoreApi } from "zustand";
import type { TerminalLauncher } from "../../hooks/useTerminalLauncher";
import type { PaneViewerData } from "../../types";
import { JevHelp } from "./components/JevHelp";
import { describeJevLayout } from "./utils/describeJevLayout";
import { runJevIntent } from "./utils/runJevIntent";

const TYPESAFE_URL = "https://typesafe.ai";

/** "/opt/bin/agy --flag" starts the program "agy". */
const programOf = (command: string) =>
	command.trim().split(/\s+/)[0]?.split(/[\\/]/).pop() ?? "";

type PaneStore = StoreApi<WorkspaceStore<PaneViewerData>>;

export function JevBar({
	workspaceId,
	store,
	rightStore,
	paneRegistry,
	sidebarOpen,
	addTerminalTab,
	launcher,
	getFocusedStore,
}: {
	workspaceId: string;
	store: PaneStore;
	rightStore: PaneStore;
	paneRegistry: PaneRegistry<PaneViewerData>;
	sidebarOpen: boolean;
	addTerminalTab: () => Promise<void>;
	launcher: TerminalLauncher;
	getFocusedStore: () => PaneStore;
}) {
	const { t } = useLingui();
	const collections = useCollections();
	const [open, setOpen] = useState(false);
	const [text, setText] = useState("");
	const [note, setNote] = useState<string | null>(null);
	const [helpOpen, setHelpOpen] = useState(false);
	const [isRunning, setIsRunning] = useState(false);
	const returnFocus = useRef<HTMLElement | null>(null);
	const ranCommand = useRef(false);
	const lastCommand = useRef<string | null>(null);
	const isOpenRef = useRef(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const boxRef = useRef<HTMLDivElement>(null);
	const utils = electronTrpc.useUtils();
	const hasKey = electronTrpc.jev.hasKey.useQuery(undefined, {
		enabled: open,
	});
	const setKey = electronTrpc.jev.setKey.useMutation();
	const ask = electronTrpc.jev.ask.useMutation();
	const openUrl = electronTrpc.external.openUrl.useMutation();
	const agentBindings = useTerminalAgentBindings(workspaceId, {
		enabled: open,
	});
	const { hostUrl } = useWorkspaceClient();
	const { data: agentConfigs = [] } = useAgentConfigs(hostUrl);
	const agents = agentConfigs.slice(0, 60).map((config) => ({
		id: config.id,
		presetId: config.presetId,
		label: config.label,
		command: programOf(config.command),
	}));
	const { mutateAsync: runAgent } = workspaceTrpc.agents.run.useMutation();
	const appearance = useTerminalAppearance();
	const launchAgent = async (agentId: string) => {
		const started = await runAgent({
			workspaceId,
			colors: terminalQueryColors(appearance.theme),
			agent: agentId,
			prompt: "",
		});
		return { terminalId: started.sessionId, label: started.label };
	};
	const needsKey = hasKey.data === false;
	const isBusy = ask.isPending || setKey.isPending || isRunning;

	const close = () => {
		isOpenRef.current = false;
		setOpen(false);
		// A command may have closed or replaced what had focus before.
		const paneStore = getFocusedStore().getState();
		const active = paneStore.getActivePane();
		if (ranCommand.current && active) paneStore.focusPane(active.pane.id);
		else returnFocus.current?.focus();
		returnFocus.current = null;
	};
	const closeRef = useRef(close);
	closeRef.current = close;

	// Escape closes the bar wherever focus is, ahead of the pane under it.
	useEffect(() => {
		if (!open) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			event.stopPropagation();
			closeRef.current();
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [open]);

	useHotkey("OPEN_JEV_BAR", () => {
		if (open) {
			close();
			return;
		}
		returnFocus.current =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		ranCommand.current = false;
		isOpenRef.current = true;
		setText("");
		setNote(null);
		setHelpOpen(false);
		setOpen(true);
	});

	const saveKey = async () => {
		try {
			await setKey.mutateAsync({ key: text });
			await utils.jev.hasKey.invalidate();
			setText("");
			setNote(null);
		} catch {
			setNote(t`Couldn't save the key on this computer.`);
		}
	};

	const runCommand = async (command: string) => {
		const focused = getFocusedStore().getState().getActivePane();
		const reply = await ask
			.mutateAsync({
				command,
				agents,
				activeMainTabId: store.getState().activeTabId,
				sidebarOpen,
				focused: focused
					? { tabId: focused.tabId, paneId: focused.pane.id }
					: null,
				tabs: describeJevLayout({
					store,
					rightStore,
					paneRegistry,
					numberedTitle: (number) => t`Tab ${number}`,
					agentOf: (terminalId) => agentBindings.get(terminalId)?.agentId,
				}),
			})
			.catch(() => ({ status: "failed" as const }));

		switch (reply.status) {
			case "repeat":
				if (lastCommand.current) await runCommand(lastCommand.current);
				else setNote(t`Nothing to repeat yet.`);
				return;
			case "single_pane":
				setNote(t`That tab has only one pane.`);
				return;
			case "need_two":
				setNote(t`Merging needs at least two tabs in the main area.`);
				return;
			case "help":
				setText("");
				setNote(null);
				setHelpOpen(true);
				return;
			case "run":
				setIsRunning(true);
				try {
					await runJevIntent(reply.intent, {
						collections,
						workspaceId,
						store,
						sidebarOpen,
						addTerminalTab,
						launcher,
						launchAgent,
					});
					ranCommand.current = true;
					lastCommand.current = command;
					setText("");
					setNote(t`Done. Type the next command, or press Esc to close.`);
				} catch {
					setNote(t`That didn't work in this workspace.`);
				} finally {
					setIsRunning(false);
				}
				return;
			case "not_layout":
				setNote(t`That doesn't look like a layout command.`);
				return;
			case "unsure":
				setNote(t`Not sure what you mean. Name what to open or close.`);
				return;
			case "no_name":
				setNote(t`What should the new name be? Try: rename this tab to Orca.`);
				return;
			case "sidebar_tab":
				setNote(t`Tabs in the right sidebar can't be renamed.`);
				return;
			case "ambiguous": {
				const titles = reply.titles.join(", ");
				setNote(
					t`More than one tab fits: ${titles}. Say which one, or latest, first or all.`,
				);
				return;
			}
			case "which_agent": {
				const names = reply.agents.join(", ");
				setNote(
					names
						? t`Which agent? You have: ${names}.`
						: t`No agents are set up on this device. Add one in Settings.`,
				);
				return;
			}
			case "no_key":
			case "bad_key":
				await utils.jev.hasKey.invalidate();
				setText("");
				setNote(
					reply.status === "bad_key"
						? t`TypeSafe rejected the key. Enter it again.`
						: null,
				);
				return;
			case "failed":
				setNote(t`Couldn't reach Jev. Try again.`);
				return;
		}
	};

	const onSubmit = (event: FormEvent) => {
		event.preventDefault();
		if (!text.trim() || isBusy || hasKey.data === undefined) return;
		void (needsKey ? saveKey() : runCommand(text));
	};

	const status = ask.isPending ? t`Asking Jev…` : note;

	return createPortal(
		<AnimatePresence>
			{open && (
				<motion.div
					key="jev-bar"
					role="dialog"
					aria-modal="true"
					aria-label={t`Ask Jev`}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					transition={{ duration: 0.16, ease: "easeOut" }}
					className="fixed inset-0 z-[100] flex items-end justify-center bg-black/55 px-4 pt-4 pb-6"
					onClick={(event) => {
						if (event.target === event.currentTarget) close();
					}}
					onKeyDown={(event) => {
						if (event.key !== "Escape") return;
						event.stopPropagation();
						close();
					}}
				>
					<motion.div
						initial={{ y: 10, scale: 0.97 }}
						animate={{ y: 0, scale: 1 }}
						exit={{ y: 10, scale: 0.97 }}
						transition={{ type: "spring", duration: 0.22, bounce: 0.3 }}
						ref={boxRef}
						className="flex max-h-[80vh] w-full max-w-[720px] flex-col"
					>
						{helpOpen && !needsKey && (
							<JevHelp agents={agents.map((agent) => agent.label)} />
						)}
						<form
							onSubmit={onSubmit}
							className="flex items-center gap-1.5 rounded-2xl border border-border bg-popover py-2.5 pr-2.5 pl-5 shadow-2xl focus-within:border-ring/60"
						>
							<input
								// biome-ignore lint/a11y/noAutofocus: the bar opens to be typed into
								autoFocus
								ref={inputRef}
								autoComplete="off"
								spellCheck={false}
								type={needsKey ? "password" : "text"}
								value={text}
								onChange={(event) => setText(event.target.value)}
								readOnly={isBusy}
								// A pane opened by a command takes focus; take it back.
								onBlur={(event) => {
									if (boxRef.current?.contains(event.relatedTarget)) return;
									requestAnimationFrame(() => {
										if (isOpenRef.current) inputRef.current?.focus();
									});
								}}
								placeholder={
									needsKey
										? t`Paste your TypeSafe API key`
										: t`Open changes, new terminal, close this…`
								}
								aria-label={needsKey ? t`TypeSafe API key` : t`Command for Jev`}
								className="min-w-0 flex-1 bg-transparent py-2.5 text-xl text-foreground outline-none placeholder:text-muted-foreground/60"
							/>
							{!needsKey && (
								<Button
									type="button"
									variant="ghost"
									size="icon"
									aria-label={t`What can Jev do?`}
									aria-pressed={helpOpen}
									onClick={() => {
										setHelpOpen((wasOpen) => !wasOpen);
										inputRef.current?.focus();
									}}
								>
									<InfoIcon />
								</Button>
							)}
							<Button
								type="submit"
								className="h-[38px] rounded-lg px-4"
								disabled={isBusy || !text.trim()}
							>
								{needsKey ? <Trans>Save</Trans> : <Trans>Send</Trans>}
							</Button>
						</form>
						<p className="min-h-[22px] px-5 pt-2.5 text-[13px] text-white/60 [text-shadow:0_1px_6px_#000]">
							{status ??
								(needsKey ? (
									<>
										<Trans>
											Jev runs on TypeSafe and needs your own key. It is stored
											encrypted on this computer.
										</Trans>{" "}
										<button
											type="button"
											className="text-white/85 underline underline-offset-2 hover:text-white"
											onClick={() => openUrl.mutate(TYPESAFE_URL)}
										>
											<Trans>Get a key</Trans>
										</button>
									</>
								) : (
									<Trans>Enter to send. Type i to see what Jev can do.</Trans>
								))}
						</p>
					</motion.div>
				</motion.div>
			)}
		</AnimatePresence>,
		document.body,
	);
}
