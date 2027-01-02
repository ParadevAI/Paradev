import { Trans, useLingui } from "@lingui/react/macro";
import { LocaleLink } from "../../../LocaleLink";
import { WINDOW_NAMES } from "../../windows";
import { DownloadActions } from "../DownloadActions";
import { Pane } from "../Pane";
import { AgentPanes } from "./components/AgentPanes";
import { InstallCommands } from "./components/InstallCommands";
import { ShellPane } from "./components/ShellPane";

export function LoopWindow() {
	const { t } = useLingui();

	return (
		<section
			id="loop"
			tabIndex={-1}
			aria-labelledby="loop-heading"
			className="grid scroll-mt-16 pt-3 outline-none lg:min-h-[min(calc(100svh-4rem-var(--bottom-bar)),62rem)] lg:grid-cols-[minmax(0,1.24fr)_minmax(0,1fr)] lg:grid-rows-[1fr_auto]"
		>
			<Pane
				title={
					<span className="text-brand-light">0:{t(WINDOW_NAMES.loop)}</span>
				}
				className="flex flex-col justify-between"
			>
				<div className="px-4 py-7 sm:px-6">
					<LocaleLink
						href="/blog/superset-is-now-paradev"
						className="text-muted-foreground text-xs leading-5 underline decoration-(color:--tty-line) underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground"
					>
						<Trans>
							Superset is now Paradev. Also, we raised an $11.5M seed
						</Trans>
					</LocaleLink>
					<h1
						id="loop-heading"
						className="mt-7 font-medium text-[min(2.5rem,11.2vw)] text-foreground leading-[1.04] tracking-[-0.06em] max-sm:text-balance sm:text-[3.25rem] lg:text-[min(4.1vw,4.75rem)]"
					>
						<Trans comment="Homepage headline. “for” is the shell keyword and stays “for” in every language.">
							Put your coding agents in&nbsp;a&nbsp;
							<span className="text-brand-light">for</span>&nbsp;loop.
						</Trans>
					</h1>
					<p
						id="hero-subheadline"
						className="mt-5 max-w-[84ch] text-pretty text-[0.9375rem] text-muted-foreground leading-6"
					>
						<Trans>
							Paradev is an open-source desktop app and CLI for Claude Code,
							Codex and any other agent that runs in a terminal. Give each one
							its own git worktree and branch on your machine, or its own
							sandbox in the cloud.
						</Trans>
					</p>
					<div className="mt-6">
						<DownloadActions source="hero" />
					</div>
				</div>
				<InstallCommands />
			</Pane>
			<ShellPane />
			<AgentPanes className="border-(color:--tty-line) lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-l" />
		</section>
	);
}
