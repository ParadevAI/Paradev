import { RiseHeadline } from "@/app/[lang]/components/HeroSection/components/RiseHeadline";
import { getGitHubStars } from "@/app/[lang]/utils/getGitHubStars";
import type { CompetitorLandingCopy } from "../../../../competitor-copy";
import { DownloadCta } from "../DownloadCta";
import { MediaFrame } from "../MediaFrame";
import { formatStarFloor } from "./utils/formatStarFloor";

export async function Hero({ copy }: { copy: CompetitorLandingCopy }) {
	const stars = formatStarFloor(await getGitHubStars());

	return (
		<section className="relative">
			<div className="mx-auto grid max-w-7xl items-center gap-10 px-6 pt-10 pb-14 sm:px-8 sm:pt-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:pt-16 lg:pb-20">
				<div>
					<h1 className="whitespace-pre-line [&_.headline-marks]:pl-0! font-medium text-[min(2.5rem,10vw)] text-foreground leading-[1.1] tracking-tight sm:text-5xl xl:text-6xl">
						<RiseHeadline lead={copy.lead} emphasis={copy.emphasis} />
					</h1>
					<p className="mt-5 max-w-xl font-light text-base text-muted-foreground sm:mt-6 sm:text-xl">
						{copy.subheadline}
					</p>
					<div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-4 sm:mt-8">
						<DownloadCta source="hero" />
						<p className="font-mono text-muted-foreground text-xs">
							{stars} GitHub stars · Open source (MIT)
						</p>
					</div>
				</div>
				<MediaFrame
					media={copy.hero}
					sizes="(min-width: 1280px) 1000px, (min-width: 1024px) 80vw, 140vw"
					priority
					className="aspect-[16/10]"
				/>
			</div>
		</section>
	);
}
