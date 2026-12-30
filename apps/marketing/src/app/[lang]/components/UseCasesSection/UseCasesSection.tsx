import { Trans } from "@lingui/react/macro";
import { SectionIntro } from "../SectionIntro";
import { BugTriageCard } from "./components/BugTriageCard";
import { CodeReviewCard } from "./components/CodeReviewCard";
import { ExperimentsCard } from "./components/ExperimentsCard";
import { MigrationsCard } from "./components/MigrationsCard";
import { MobileQaCard } from "./components/MobileQaCard";
import { QaCard } from "./components/QaCard";

export function UseCasesSection() {
	return (
		<section
			id="use-cases"
			className="scroll-mt-16 bg-background py-20 lg:py-28"
		>
			<div className="line-shell">
				<SectionIntro
					title={
						<Trans>
							What teams
							<br />
							hand off.
						</Trans>
					}
				>
					<Trans>
						Testing, bug fixes, migrations, reviews and experiments. Give
						Paradev the whole job and get back work you can merge.
					</Trans>
				</SectionIntro>
				<div className="grid gap-[1.125rem] lg:grid-cols-2">
					<QaCard />
					<BugTriageCard />
					<MigrationsCard />
					<CodeReviewCard />
					<ExperimentsCard />
					<MobileQaCard />
				</div>
			</div>
		</section>
	);
}
