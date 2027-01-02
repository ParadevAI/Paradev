import { Trans, useLingui } from "@lingui/react/macro";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { TESTIMONIALS } from "@/app/[lang]/components/WallOfLoveSection/constants";
import { CAPTION_TYPE, LINK, PAGE_MARGIN } from "../../constants";

const LETTER_IDS = ["ericclemmons", "fcoury"];

const LETTERS = LETTER_IDS.flatMap(
	(letterId) => TESTIMONIALS.find(({ id }) => id === letterId) ?? [],
);

export function Letters() {
	const { i18n } = useLingui();

	return (
		<section className={`pt-20 lg:pt-32 ${PAGE_MARGIN}`}>
			<ul className="grid gap-x-6 gap-y-12 md:grid-cols-2">
				{LETTERS.map((letter) => (
					<li key={letter.id}>
						<figure className="max-w-[34rem]">
							<blockquote
								lang="en"
								cite={letter.url}
								className={`text-pretty text-foreground ${CAPTION_TYPE}`}
							>
								{letter.content}
							</blockquote>
							<figcaption className="mt-5 leading-relaxed text-muted-foreground">
								<a
									href={letter.url}
									target="_blank"
									rel="noopener noreferrer"
									className={LINK}
								>
									{letter.author}
								</a>
								{letter.role && (
									<span className="block">{i18n._(letter.role)}</span>
								)}
							</figcaption>
						</figure>
					</li>
				))}
			</ul>
			<LocaleLink href="/reviews" className={`mt-12 inline-block ${LINK}`}>
				<Trans context="customer reviews of Paradev">Reviews</Trans>
			</LocaleLink>
		</section>
	);
}
