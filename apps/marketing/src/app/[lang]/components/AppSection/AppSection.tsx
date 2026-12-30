import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { AmbientField } from "../AmbientField";
import { PlayOnView } from "../PlayOnView";
import { SectionIntro } from "../SectionIntro";
import { ThreadChat } from "./components/ThreadChat";
import { ThreadDiff } from "./components/ThreadDiff";
import { ThreadList } from "./components/ThreadList";

export function AppSection() {
	return (
		<section
			id="how-it-works"
			className="relative scroll-mt-16 overflow-x-clip pt-20 sm:pt-32"
		>
			<Image
				src="/vision/factory/dots-app.webp"
				alt=""
				width={2880}
				height={880}
				unoptimized
				className="pointer-events-none absolute top-8 left-1/2 hidden h-auto w-full min-w-[90rem] max-w-none -translate-x-1/2 motion-reduce:md:block"
			/>
			<AmbientField
				variant="dots"
				className="absolute inset-x-0 top-8 hidden h-[27.5rem] motion-safe:md:block"
			/>
			<div className="relative mx-auto max-w-7xl px-5 sm:px-8">
				<SectionIntro
					centered
					eyebrow={<Trans>The app</Trans>}
					title={
						<Trans>
							Hand it over.
							<br />
							Get back something to merge.
						</Trans>
					}
				>
					<Trans>
						Each thread works on its own branch. You see the plan, the diff and
						the checks in one window.
					</Trans>
				</SectionIntro>
				<PlayOnView
					aria-hidden
					className="play-card relative isolate mt-14 h-[42.5rem] overflow-hidden rounded-[14px] bg-[url(/vision/factory/ember-wide.webp)] bg-cover bg-center px-3 pt-6 select-none sm:px-[4.2%] sm:pt-[3.25rem]"
				>
					<AmbientField
						variant="ember-wide"
						className="absolute inset-0 -z-10"
					/>
					<div className="flex h-[40rem] overflow-hidden rounded-t-[14px] bg-card text-sm shadow-[0_30px_80px_-20px_#280a008c]">
						<ThreadList />
						<ThreadChat />
						<ThreadDiff />
					</div>
				</PlayOnView>
			</div>
		</section>
	);
}
