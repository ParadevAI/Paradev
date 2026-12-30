"use client";

import { useLingui } from "@lingui/react/macro";
import { useInView, useReducedMotion } from "framer-motion";
import { Pause, Play } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { setMotionPaused, useMotionPaused } from "../../hooks/useMotionPaused";

interface LoopingArtProps {
	name: "tower" | "loop" | "gate" | "floor" | "anywhere";
	width: number;
	height: number;
	priority?: boolean;
	className?: string;
	controlClassName?: string;
}

export function LoopingArt({
	name,
	width,
	height,
	priority = false,
	className = "",
	controlClassName,
}: LoopingArtProps) {
	const { t } = useLingui();
	const root = useRef<HTMLDivElement>(null);
	const video = useRef<HTMLVideoElement>(null);
	const near = useInView(root, { once: true, margin: "300px" });
	const visible = useInView(root);
	const still = useReducedMotion();
	const [mounted, setMounted] = useState(false);
	const paused = useMotionPaused();
	const [ready, setReady] = useState(false);
	const moving = mounted && near && !still;
	const label = paused
		? t({ message: "Play the animation" })
		: t({ message: "Pause the animation" });

	useEffect(() => setMounted(true), []);

	useEffect(() => {
		if (!moving || !video.current) return;
		if (visible && !paused) void video.current.play().catch(() => {});
		else video.current.pause();
	}, [moving, visible, paused]);

	return (
		<div ref={root} className={className}>
			<div className="pointer-events-none relative mix-blend-multiply select-none">
				<Image
					src={`/vision/factory/${name}.webp`}
					alt=""
					width={width}
					height={height}
					preload={priority}
					unoptimized
					className="block h-auto w-full"
				/>
				{moving && (
					<video
						ref={video}
						src={`/vision/factory/${name}.mp4`}
						muted
						loop
						playsInline
						preload="auto"
						aria-hidden
						onPlaying={() => setReady(true)}
						className={`absolute inset-0 size-full ${ready ? "" : "opacity-0"}`}
					/>
				)}
			</div>
			{controlClassName && ready && !still && (
				<button
					type="button"
					onClick={() => setMotionPaused(!paused)}
					aria-label={label}
					title={label}
					className={`absolute z-10 grid size-8 place-items-center rounded-full border border-border bg-card/90 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:size-11 ${controlClassName}`}
				>
					{paused ? (
						<Play aria-hidden className="size-3 fill-current" />
					) : (
						<Pause
							aria-hidden
							className="size-3 fill-current"
							strokeWidth={1}
						/>
					)}
				</button>
			)}
		</div>
	);
}
