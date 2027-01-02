import { Trans } from "@lingui/react/macro";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { SectionIntro } from "@/app/[lang]/components/SectionIntro";
import { AgentDelegation } from "./components/AgentDelegation";
import { AutomationRow } from "./components/AutomationRow";
import { AUTOMATIONS } from "./constants";

const SHAPE_STRIDE = 37;

export function AutomationsSection() {
	return (
		<section className="pt-20 sm:pt-28">
			<div className="mx-auto max-w-7xl px-6 sm:px-8">
				<SectionIntro
					title={<Trans>Start agents from Slack or on a schedule.</Trans>}
				>
					<Trans>
						An automation starts an agent when something happens in GitHub,
						Slack, Linear, or Sentry, or at a time you set. Each run gets a
						workspace that you can open and continue.
					</Trans>
				</SectionIntro>
				<div className="mt-10 flex justify-between gap-4 pb-3 font-mono text-muted-foreground text-xs sm:mt-12 lg:grid lg:grid-cols-[23rem_1fr_auto] xl:grid-cols-[29rem_1fr_auto]">
					<span className="lg:col-start-2">
						<Trans>Last 7 days</Trans>
					</span>
					<span>
						<Trans>Paid plans</Trans>
					</span>
				</div>
				<ul className="border-border border-t">
					{AUTOMATIONS.map((automation, row) => (
						<AutomationRow
							key={automation.name}
							automation={automation}
							shapeOffset={row * SHAPE_STRIDE}
						/>
					))}
				</ul>
				<LocaleLink
					href="/automations"
					className="mt-6 inline-block text-foreground text-sm underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
				>
					<Trans>See what you can automate</Trans>
				</LocaleLink>
				<AgentDelegation />
			</div>
		</section>
	);
}
