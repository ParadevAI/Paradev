"use client";

import { Trans } from "@lingui/react/macro";
import { ArrowUpRight, Play } from "lucide-react";
import { type MouseEvent, useRef, useState } from "react";
import { startPlayback } from "./utils/startPlayback";

export function CustomerVideo() {
	const videoRef = useRef<HTMLVideoElement>(null);
	const [started, setStarted] = useState(false);

	async function play(event: MouseEvent<HTMLButtonElement>) {
		const video = videoRef.current;
		if (!video) return;
		setStarted(await startPlayback(video, event.currentTarget));
	}

	return (
		<section className="mb-24 md:mb-32">
			<h2
				id="customer-interviews"
				className="mb-6 scroll-mt-24 text-2xl md:text-3xl font-normal text-foreground"
			>
				<Trans>What our customers say</Trans>
			</h2>
			<figure>
				<div className="relative overflow-hidden rounded-lg border border-border bg-black">
					<video
						ref={videoRef}
						aria-labelledby="customer-interviews"
						className="block aspect-video w-full"
						src="/team/customers.mp4"
						poster="/team/customers.jpg"
						controls={started}
						tabIndex={started ? 0 : -1}
						onError={() => setStarted(false)}
						playsInline
						preload="none"
					>
						<track kind="captions" srcLang="en" src="/team/customers.en.vtt" />
					</video>
					{!started && (
						<button
							type="button"
							onClick={play}
							className="group absolute inset-0 flex cursor-pointer items-end bg-gradient-to-t from-black/50 to-transparent to-40% p-4 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white sm:p-8"
						>
							<span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-medium text-black transition-colors group-hover:bg-neutral-200">
								<Play className="size-4 fill-current" aria-hidden="true" />
								<Trans>Watch video</Trans>
								<time dateTime="PT1M" className="text-neutral-600 tabular-nums">
									1:00
								</time>
							</span>
						</button>
					)}
				</div>
				<figcaption className="mt-3 flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:justify-between sm:gap-6">
					<span>
						<Trans>
							We spoke with teams at Adam, Browser Use, Courier, Trainloop, and
							Wordware when Paradev was called Superset.
						</Trans>
					</span>
					<a
						href="https://x.com/FlyaKiet/status/2059318680635560260"
						target="_blank"
						rel="noopener noreferrer"
						className="inline-flex shrink-0 items-center gap-1 self-start text-foreground underline-offset-4 hover:underline"
					>
						<Trans>View on X</Trans>
						<ArrowUpRight className="size-4" aria-hidden="true" />
					</a>
				</figcaption>
			</figure>
		</section>
	);
}
