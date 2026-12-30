import { Trans } from "@lingui/react/macro";
import { SectionIntro } from "../SectionIntro";
import { LinearCard } from "./components/LinearCard";
import { SlackCard } from "./components/SlackCard";
import { TerminalCard } from "./components/TerminalCard";
import { ToolsCard } from "./components/ToolsCard";

export function IntegrationsSection() {
	return (
		<section className="scroll-mt-16 bg-background py-20 lg:py-28">
			<div className="line-shell">
				<SectionIntro
					title={
						<Trans>
							Works where
							<br />
							you work.
						</Trans>
					}
				>
					<Trans>
						Start an agent from the tools your team already has open. The answer
						comes back to the same place.
					</Trans>
				</SectionIntro>
				<div className="grid gap-[1.125rem] lg:grid-cols-2">
					<SlackCard />
					<LinearCard />
					<TerminalCard />
					<ToolsCard />
				</div>
			</div>
		</section>
	);
}
