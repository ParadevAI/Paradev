import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { totalChanges } from "../../../../../../sessions";
import { AgentState } from "../../../../../AgentState";
import { ChangeCount } from "../../../../../ChangeCount";
import { type AppState, panesOf } from "../../appState";
import { BINDINGS, type Keymap } from "../../bindings";
import { EmptyWorkspace } from "./components/EmptyWorkspace";
import { PaneLayout } from "./components/PaneLayout";

const TEXT_INPUTS = new Set([
	"NEW_WORKSPACE",
	"QUICK_OPEN",
	"FIND_IN_TERMINAL",
	"OPEN_COMMAND_PALETTE",
]);

interface AppViewProps {
	state: AppState;
	keymap: Keymap;
}

export function AppView({ state, keymap }: AppViewProps) {
	const { t } = useLingui();
	const workspace = state.workspaces[state.activeWorkspace];
	if (!workspace) return null;
	const tab = workspace.tabs[workspace.activeTab];
	const changes = workspace.session?.changes ?? [];
	const overlay = BINDINGS.find(({ id }) => id === state.overlayBindingId);

	const tabTitles = workspace.tabs.map(({ id, layout }) => ({
		id,
		title: {
			agent: workspace.session?.agent,
			terminal: t({ message: "Terminal" }),
			chat: t({ message: "Chat" }),
			browser: "localhost:3000",
			changes: t({ message: "Changes" }),
		}[panesOf(layout)[0]?.kind ?? "terminal"],
	}));

	return (
		<div
			aria-hidden="true"
			className="relative flex h-60 select-none border-(color:--tty-line) border-t text-[0.6875rem] text-muted-foreground leading-4 sm:text-xs sm:leading-[1.125rem] lg:h-[16.5rem]"
		>
			<div
				className={cn(
					"shrink-0 border-(color:--tty-line) border-r bg-foreground/[0.03]",
					state.showWorkspaces ? "w-32 sm:w-52" : "w-9 sm:w-12",
				)}
			>
				<p className="flex h-8 items-center border-(color:--tty-line) border-b px-3 text-foreground sm:px-4">
					{state.showWorkspaces && "acme-web"}
				</p>
				<ol>
					{state.workspaces.map(({ name, session }, index) => (
						<li
							key={name}
							className={cn(
								"flex h-7 items-center gap-[1ch] border-l-2 border-l-transparent pr-3 pl-2.5 sm:pr-4 sm:pl-3.5",
								index === state.activeWorkspace &&
									"border-l-brand bg-foreground/[0.08] text-foreground",
							)}
						>
							<span className="text-(color:--tty-dim)">{index + 1}</span>
							{state.showWorkspaces && (
								<>
									<span className="min-w-0 flex-1 truncate">{name}</span>
									{session && <AgentState state={session.state} markOnly />}
								</>
							)}
						</li>
					))}
				</ol>
			</div>
			<div className="flex min-w-0 flex-1 flex-col">
				<ol className="flex h-8 shrink-0 border-(color:--tty-line) border-b bg-foreground/[0.03]">
					{tabTitles.map(({ id, title }, index) => (
						<li
							key={id}
							className={cn(
								"-mb-px flex min-w-0 max-w-36 flex-1 items-center border-(color:--tty-line) border-r border-b px-1.5 sm:px-3",
								index === workspace.activeTab &&
									"border-b-transparent bg-background text-foreground",
							)}
						>
							<span className="truncate">{title}</span>
						</li>
					))}
				</ol>
				{tab ? (
					<PaneLayout
						layout={tab.layout}
						focusedPaneId={tab.focusedPaneId}
						workspace={workspace}
					/>
				) : (
					<EmptyWorkspace keymap={keymap} />
				)}
				{state.showChanges && (
					<p className="flex h-7 shrink-0 items-center gap-[2ch] border-(color:--tty-line) border-t px-3 sm:hidden">
						{changes.length > 0 ? (
							<>
								{t({ message: "Changes" })}
								<ChangeCount {...totalChanges(changes)} />
							</>
						) : (
							t({ message: "No changes" })
						)}
					</p>
				)}
			</div>
			{state.showChanges && (
				<div className="hidden w-52 shrink-0 border-(color:--tty-line) border-l bg-foreground/[0.03] sm:block lg:w-60">
					<p className="flex h-8 items-center border-(color:--tty-line) border-b px-4 text-foreground">
						{t({ message: "Changes" })}
					</p>
					<ul className="px-4 py-1">
						{changes.length === 0 && <li>{t({ message: "No changes" })}</li>}
						{changes.map(({ file, added, removed }) => (
							<li
								key={file}
								className="flex h-7 items-center justify-between gap-[2ch]"
							>
								<span className="truncate">{file}</span>
								<ChangeCount added={added} removed={removed} />
							</li>
						))}
					</ul>
				</div>
			)}
			{overlay && (
				<div className="absolute top-12 left-1/2 w-[min(24rem,80%)] -translate-x-1/2 border border-foreground/40 bg-background text-foreground">
					<p className="px-4 py-2.5">{t(overlay.label)}</p>
					{TEXT_INPUTS.has(overlay.id) && (
						<p className="border-(color:--tty-line) border-t px-4 py-2.5">
							<span className="tty-caret inline-block h-[1.2em] w-[1ch] translate-y-[0.2em] bg-brand" />
						</p>
					)}
				</div>
			)}
		</div>
	);
}
