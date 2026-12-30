import { Trans } from "@lingui/react/macro";
import { SectionIntro } from "../SectionIntro";
import { AnyAgentCard } from "./components/AnyAgentCard";
import { SubscriptionsCard } from "./components/SubscriptionsCard";
import { ThreadModelsCard } from "./components/ThreadModelsCard";

export function ModelsSection() {
	return (
		<section className="scroll-mt-16 bg-concrete py-20 lg:py-28">
			<div className="line-shell">
				<SectionIntro
					title={
						<Trans>
							Bring your
							<br />
							own models.
						</Trans>
					}
				>
					<Trans>
						Use the subscriptions and keys you already pay for. Pick a model for
						every thread, or let your Dev choose.
					</Trans>
				</SectionIntro>
				<div className="grid gap-[1.125rem] lg:grid-cols-3">
					<SubscriptionsCard />
					<AnyAgentCard />
					<ThreadModelsCard />
				</div>
			</div>
		</section>
	);
}
