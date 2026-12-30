import { Trans } from "@lingui/react/macro";
import { SectionIntro } from "../SectionIntro";
import { AutofixCard } from "./components/AutofixCard";
import { AutomationsCard } from "./components/AutomationsCard";
import { GuidedReviewCard } from "./components/GuidedReviewCard";
import { LivePreviewsCard } from "./components/LivePreviewsCard";
import { MultiplayerCard } from "./components/MultiplayerCard";
import { PagesCard } from "./components/PagesCard";
import { RunAnywhereCard } from "./components/RunAnywhereCard";

export function ReviewSection() {
	return (
		<section
			id="features"
			className="mx-auto w-full max-w-7xl scroll-mt-16 px-5 pt-20 sm:px-8 sm:pt-24"
		>
			<SectionIntro
				eyebrow={<Trans>Review</Trans>}
				title={
					<Trans>
						From first prompt
						<br />
						to merged
					</Trans>
				}
			>
				<Trans>
					Checks, reviews and comments go straight back to the agent, so what
					reaches you is ready.
				</Trans>
			</SectionIntro>
			<div className="grid gap-3 lg:grid-cols-12">
				<AutofixCard className="lg:col-span-12 lg:h-[31.25rem]" />
				<GuidedReviewCard className="lg:col-span-7 lg:h-[26.25rem]" />
				<MultiplayerCard className="lg:col-span-5 lg:h-[26.25rem]" />
				<AutomationsCard className="max-lg:min-h-[26.25rem] lg:col-span-4 lg:h-[26.25rem]" />
				<LivePreviewsCard className="h-[26.25rem] lg:col-span-4" />
				<PagesCard className="h-[26.25rem] lg:col-span-4" />
				<RunAnywhereCard className="lg:col-span-12" />
			</div>
		</section>
	);
}
