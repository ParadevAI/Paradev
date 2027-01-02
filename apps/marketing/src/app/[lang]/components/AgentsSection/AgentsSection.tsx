import { Plural, Trans } from "@lingui/react/macro";
import { SectionIntro } from "@/app/[lang]/components/SectionIntro";
import { BUILT_IN_AGENTS } from "./constants";

export function AgentsSection() {
	const agentCount = BUILT_IN_AGENTS.length;

	return (
		<section className="pt-20 sm:pt-28">
			<div className="mx-auto max-w-7xl px-6 sm:px-8">
				<SectionIntro
					title={<Trans>Use the agents you already pay for.</Trans>}
				>
					<Trans>
						Paradev comes set up for{" "}
						<Plural value={agentCount} one="# agent" other="# agents" />, and
						you can add your own. They run on your subscriptions and API keys,
						so your provider bills you directly.
					</Trans>
				</SectionIntro>
				<ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2 border-border border-t pt-8 font-light text-[1.375rem] text-foreground tracking-[-0.02em] sm:mt-12 sm:gap-x-10 sm:gap-y-4 sm:text-4xl">
					{BUILT_IN_AGENTS.map((agent) => (
						<li key={agent}>{agent}</li>
					))}
					<li className="text-muted-foreground">
						<Trans>and any other CLI agent</Trans>
					</li>
				</ul>
			</div>
		</section>
	);
}
