import { Trans, useLingui } from "@lingui/react/macro";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { AgentTracks } from "./components/AgentTracks";
import { HeroActions } from "./components/HeroActions";
import { HeroHeadline } from "./components/HeroHeadline";
import { LogoRow } from "./components/LogoRow";

export function HeroSection() {
	const { t } = useLingui();

	return (
		<section>
			<div className="mx-auto max-w-7xl px-6 pt-8 sm:px-8 sm:pt-14">
				<LocaleLink
					href="/blog/superset-is-now-paradev"
					className="group font-mono text-muted-foreground text-xs transition-colors hover:text-foreground"
				>
					<Trans>Superset is now Paradev. Also, we raised an $11.5M seed</Trans>{" "}
					<span
						aria-hidden="true"
						className="inline-block transition-transform group-hover:translate-x-0.5"
					>
						→
					</span>
				</LocaleLink>

				<div className="mt-6 grid gap-x-12 gap-y-6 sm:mt-8 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-end">
					<HeroHeadline
						lines={[
							t({
								message: "Run an Army of",
								comment:
									"Homepage headline, line 1 of 2. Line 2 is “Coding Agents”; reorder the two lines if the language needs it.",
							}),
							t({
								message: "Coding Agents",
								comment:
									"Homepage headline, line 2 of 2, after “Run an Army of”.",
							}),
						]}
					/>
					<div className="space-y-6">
						<p
							id="hero-subheadline"
							className="text-pretty text-base text-muted-foreground leading-relaxed sm:text-lg"
						>
							<Trans>
								The open-source desktop app for running Claude Code, Codex, and
								any other CLI agent in parallel, each in its own Git worktree.
							</Trans>
						</p>
						<HeroActions />
					</div>
				</div>

				<div className="mt-8 mb-6 sm:mt-10 sm:mb-8">
					<LogoRow />
				</div>
			</div>
			<AgentTracks />
		</section>
	);
}
