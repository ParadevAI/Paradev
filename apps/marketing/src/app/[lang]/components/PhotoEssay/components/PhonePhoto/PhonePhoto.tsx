import { Trans, useLingui } from "@lingui/react/macro";
import Image from "next/image";
import { StoreBadges } from "@/app/[lang]/components/StoreBadges";
import { PAGE_MARGIN } from "../../constants";
import { Caption } from "../Caption";

export function PhonePhoto() {
	const { t } = useLingui();

	return (
		<section id="mobile" className="mt-32 scroll-mt-16 bg-brand lg:mt-72">
			<figure
				className={`pt-14 [--brand:#000] [--foreground:#000] [--muted-foreground:#000] lg:grid lg:grid-cols-12 lg:items-start lg:gap-x-6 lg:pt-28 ${PAGE_MARGIN}`}
			>
				<Caption
					title={<Trans>The same comment, from a phone.</Trans>}
					footer={<StoreBadges source="home" />}
					className="lg:col-span-6 lg:pt-[25.75rem]"
				>
					<Trans>
						Paradev for iPhone, iPad, and Android opens the same workspaces as
						your computer. Start agents, answer them, and review their changes.
						The app needs Paradev Pro.
					</Trans>
				</Caption>
				<Image
					src="/images/home/phone.webp"
					alt={t({
						message:
							"The same changes and the same comment on line 19, in Paradev on a phone.",
					})}
					width={766}
					height={1323}
					sizes="(min-width: 64rem) 27rem, 20rem"
					className="mx-auto mt-14 h-auto w-full max-w-80 lg:col-span-5 lg:col-start-7 lg:mx-0 lg:mt-0 lg:max-w-[27rem]"
				/>
			</figure>
		</section>
	);
}
