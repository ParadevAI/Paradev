import { Trans, useLingui } from "@lingui/react/macro";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { LINK, PAGE_MARGIN } from "../../constants";
import { Caption } from "../Caption";
import { Photo } from "../Photo";

export function PageThreadPhoto() {
	const { t } = useLingui();

	return (
		<section className="pt-32 lg:pt-72">
			<figure className="lg:grid lg:grid-cols-12 lg:items-start">
				<div className="bg-[#ece8e5] lg:col-span-8">
					<Photo
						alt={t({
							message:
								"A report with a comment thread. A teammate asks where a number comes from. Claude checks it and adds a footnote.",
						})}
						wide={{
							src: "/images/home/page-thread.webp",
							width: 2845,
							height: 1880,
							sizes: "(min-width: 64rem) 66vw, 100vw",
						}}
						narrow={{
							src: "/images/home/page-thread-phone.webp",
							width: 1870,
							height: 1720,
							sizes: "100vw",
						}}
						className="h-auto w-full mix-blend-multiply"
					/>
				</div>
				<Caption
					title={<Trans>Ask where a number came from.</Trans>}
					footer={
						<LocaleLink href="/pages" className={LINK}>
							<Trans>Explore Pages</Trans>
						</LocaleLink>
					}
					className={`mt-6 lg:sticky lg:top-28 lg:col-span-4 lg:mt-0 ${PAGE_MARGIN}`}
				>
					<Trans>
						An agent can publish its findings as a page. Your team pins
						questions to it, and the agent answers in the thread.
					</Trans>
				</Caption>
			</figure>
		</section>
	);
}
