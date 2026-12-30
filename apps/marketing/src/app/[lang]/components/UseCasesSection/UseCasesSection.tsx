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
			className="mx-auto w-full max-w-7xl scroll-mt-16 px-5 pt-20 sm:px-8 sm:pt-24"
		>
			<SectionIntro
				eyebrow={<Trans>Use cases</Trans>}
				title={<Trans>What teams hand off</Trans>}
			>
				<Trans>Give Paradev the whole job, not a prompt at a time.</Trans>
			</SectionIntro>
			<div className="grid gap-3 lg:grid-cols-12">
				<QaCard className="lg:col-span-7 lg:h-[28.25rem]" />
				<BugTriageCard className="lg:col-span-5 lg:h-[28.25rem]" />
				<MigrationsCard className="max-lg:min-h-[24rem] lg:col-span-5 lg:h-[25.5rem]" />
				<CodeReviewCard className="lg:col-span-7 lg:h-[25.5rem]" />
				<MobileQaCard className="lg:col-span-7 lg:h-[26.25rem]" />
				<ExperimentsCard className="lg:col-span-5 lg:h-[26.25rem]" />
			</div>
			<hr className="mt-20 border-border sm:mt-[6.875rem]" />
		</section>
	);
}
