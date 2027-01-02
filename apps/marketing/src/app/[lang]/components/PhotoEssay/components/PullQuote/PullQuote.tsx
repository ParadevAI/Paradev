import { useLingui } from "@lingui/react/macro";
import { TESTIMONIALS } from "@/app/[lang]/components/WallOfLoveSection/constants";
import { BODY_TYPE, LINK, PAGE_MARGIN } from "../../constants";
import { PIXEL_TYPE } from "../../utils/geistPixel";

const SPEAKER = TESTIMONIALS.find(({ id }) => id === "AIC_Hugo");

export function PullQuote() {
	const { i18n } = useLingui();
	if (!SPEAKER) return null;
	const [quote] = SPEAKER.content.split("\n");

	return (
		<figure className={`pt-32 lg:pt-72 ${PAGE_MARGIN}`}>
			<blockquote
				lang="en"
				cite={SPEAKER.url}
				className={`-ml-(--pixel) max-w-[17em] text-balance text-foreground ${PIXEL_TYPE} [--pixel:1.25px] min-[22.5rem]:[--pixel:1.5px] md:[--pixel:2px] xl:[--pixel:3px]`}
			>
				{quote}
			</blockquote>
			<figcaption
				className={`mt-7 text-muted-foreground lg:mt-10 ${BODY_TYPE}`}
			>
				<a
					href={SPEAKER.url}
					target="_blank"
					rel="noopener noreferrer"
					className={`font-semibold ${LINK}`}
				>
					{SPEAKER.author}
				</a>
				{SPEAKER.role && <span className="block">{i18n._(SPEAKER.role)}</span>}
			</figcaption>
		</figure>
	);
}
