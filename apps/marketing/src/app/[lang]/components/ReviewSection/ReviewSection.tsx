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
		<section id="features" className="scroll-mt-16 bg-concrete py-20 lg:py-28">
			<div className="line-shell">
				<SectionIntro
					title={
						<Trans>
							From first prompt
							<br />
							to merged.
						</Trans>
					}
				>
					<Trans>
						Autofix, guided reviews, previews and automations, in one place for
						the whole team.
					</Trans>
				</SectionIntro>
				<div className="grid gap-[1.125rem] lg:grid-cols-10">
					<AutofixCard className="lg:col-span-10" />
					<GuidedReviewCard className="lg:col-span-6" />
					<MultiplayerCard className="lg:col-span-4" />
					<AutomationsCard className="lg:col-span-4" />
					<LivePreviewsCard className="lg:col-span-6" />
					<PagesCard className="lg:col-span-5" />
					<RunAnywhereCard className="lg:col-span-5" />
				</div>
			</div>
		</section>
	);
}
