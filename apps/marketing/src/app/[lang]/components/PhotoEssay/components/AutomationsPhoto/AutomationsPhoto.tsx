import { Trans, useLingui } from "@lingui/react/macro";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { LINK, PAGE_MARGIN } from "../../constants";
import { Caption } from "../Caption";
import { Photo } from "../Photo";

export function AutomationsPhoto() {
	const { t } = useLingui();

	return (
		<section className="pt-28 lg:pt-52">
			<figure>
				<Photo
					alt={t({
						message:
							"An automation named Daily release digest. Every day at 09:00 it starts Claude in a new cloud workspace to review the last 24 hours of merged pull requests.",
					})}
					wide={{
						src: "/images/home/automation.webp",
						width: 3618,
						height: 1683,
						sizes: "100vw",
					}}
					narrow={{
						src: "/images/home/automation-phone.webp",
						width: 2244,
						height: 3384,
						sizes: "100vw",
					}}
					className="h-auto w-full"
				/>
				<Caption
					title={<Trans>Every morning at nine.</Trans>}
					footer={
						<LocaleLink href="/automations" className={LINK}>
							<Trans>Automations</Trans>
						</LocaleLink>
					}
					className={`mt-6 lg:mt-9 ${PAGE_MARGIN}`}
				>
					<Trans>
						Claude reads the last day's pull requests and writes a digest. It
						runs in the cloud, so your laptop can be closed. GitHub, Slack,
						Linear, and Sentry events can start an agent too. This needs Paradev
						Pro.
					</Trans>
				</Caption>
			</figure>
		</section>
	);
}
