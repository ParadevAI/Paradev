import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import { LocaleLink } from "../LocaleLink";
import agentsWorking from "./agents-working.webp";

export function EvidenceSection() {
	const { t } = useLingui();

	return (
		<section
			id="features"
			aria-labelledby="how-it-works"
			className="mx-auto grid w-full max-w-7xl scroll-mt-24 grid-cols-1 items-center gap-12 px-6 py-20 sm:px-8 lg:grid-cols-[minmax(0,1fr)_55%] lg:py-32 xl:gap-16"
		>
			<div>
				<h2
					id="how-it-works"
					className="scroll-mt-24 text-balance font-[family-name:var(--font-editorial)] font-medium text-[clamp(3.25rem,5.5vw,4.375rem)] text-foreground leading-[1.04] tracking-tight [overflow-wrap:anywhere]"
				>
					<Trans>One window for every branch.</Trans>
				</h2>
				<p className="mt-6 max-w-lg text-pretty text-lg text-muted-foreground leading-relaxed">
					<Trans>
						While Claude Code fixes a flaky test, Codex can work on dark mode in
						the same repo. Each task gets its own Git worktree and a separate
						copy of the files.
					</Trans>
				</p>
				<LocaleLink
					href="/parallel-coding-agents"
					className="mt-6 inline-flex items-center gap-1.5 font-medium text-[#a83917] underline-offset-4 hover:underline"
				>
					<Trans>Read the guide to parallel coding agents</Trans>
					<ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
				</LocaleLink>
			</div>
			<Image
				src={agentsWorking}
				alt={t({
					message: "Claude Code and Codex working on separate tasks in Paradev",
				})}
				sizes="(min-width: 80rem) 669px, (min-width: 64rem) calc(55vw - 2.2rem), (min-width: 40rem) calc(100vw - 4rem), calc(100vw - 3rem)"
				className="h-auto w-full rounded-xl shadow-xl shadow-black/15"
			/>
		</section>
	);
}
