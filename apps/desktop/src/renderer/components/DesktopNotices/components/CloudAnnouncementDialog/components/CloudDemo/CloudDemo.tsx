import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { usePrefersReducedMotion } from "@superset/ui/hooks/use-prefers-reduced-motion";
import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import demo from "./assets/cloud.mp4";
import poster from "./assets/cloud-poster.webp";
import sky from "./assets/sky.webp";

export function CloudDemo() {
	const { t } = useLingui();
	const reduceMotion = usePrefersReducedMotion();
	const video = useRef<HTMLVideoElement>(null);
	const [playing, setPlaying] = useState(false);
	const [unavailable, setUnavailable] = useState(false);

	useEffect(() => {
		if (reduceMotion) video.current?.pause();
	}, [reduceMotion]);

	function togglePlayback() {
		const player = video.current;
		if (!player) return;
		if (player.paused) {
			void player.play().catch(() => setPlaying(false));
		} else {
			player.pause();
		}
	}

	return (
		<div className="relative row-start-1 flex min-w-0 items-center overflow-hidden border-b border-border bg-[#070708] md:row-auto md:border-b-0 md:border-l">
			<div
				className="absolute inset-0 hidden bg-[size:184%_auto] bg-no-repeat [mask-image:linear-gradient(black,transparent_27%,transparent_76%,rgb(0_0_0_/_72%)_98%)] md:block"
				style={{
					backgroundImage: `url(${sky}),url(${sky})`,
					backgroundPosition: "right top, 8% bottom",
				}}
			/>
			<video
				ref={video}
				src={demo}
				poster={poster}
				autoPlay={!reduceMotion}
				loop
				muted
				playsInline
				preload={reduceMotion ? "none" : "auto"}
				onPlay={() => setPlaying(true)}
				onPause={() => setPlaying(false)}
				onError={() => setUnavailable(true)}
				aria-label={t({
					message:
						"In an existing project, click the plus button, select Cloud and enter a prompt.",
				})}
				className="relative aspect-video w-full md:[mask-image:linear-gradient(transparent,black_8%,black_91%,transparent)]"
			/>
			{!unavailable && (
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={
						playing ? t({ message: "Pause demo" }) : t({ message: "Play demo" })
					}
					onClick={togglePlayback}
					className="absolute right-3 bottom-3 rounded-full bg-black/70 text-white ring-1 ring-white/15 backdrop-blur-sm hover:bg-neutral-800 hover:text-white"
				>
					{playing ? (
						<Pause className="size-3.5" />
					) : (
						<Play className="size-3.5" />
					)}
				</Button>
			)}
		</div>
	);
}
