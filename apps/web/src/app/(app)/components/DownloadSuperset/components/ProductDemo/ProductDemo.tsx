"use client";

import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { MeshGradient } from "@superset/ui/mesh-gradient";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

const DEMO_OPTIONS: {
	id: string;
	label: MessageDescriptor;
	videoPath: string;
	colors: readonly [string, string, string, string];
}[] = [
	{
		id: "agents",
		label: msg({
			message: "Use Any Agents",
		}),
		videoPath: "/hero/agents.mp4",
		colors: ["#7f1d1d", "#991b1b", "#450a0a", "#1a1a2e"] as const,
	},
	{
		id: "worktrees",
		label: msg({
			message: "Create Parallel Branches",
		}),
		videoPath: "/hero/worktrees.mp4",
		colors: ["#1e40af", "#1e3a8a", "#172554", "#1a1a2e"] as const,
	},
	{
		id: "changes",
		label: msg({ message: "See Changes" }),
		videoPath: "/hero/changes.mp4",
		colors: ["#b45309", "#92400e", "#78350f", "#1a1a2e"] as const,
	},
	{
		id: "open-in",
		label: msg({
			message: "Open in Any IDE",
		}),
		videoPath: "/hero/open-in.mp4",
		colors: ["#047857", "#065f46", "#064e3b", "#1a1a2e"] as const,
	},
];

const FADE = { duration: 0.5, ease: "easeInOut" } as const;

function DemoVideo({
	id,
	src,
	isActive,
	preload,
	onShowable,
	onReady,
}: {
	id: string;
	src: string;
	isActive: boolean;
	preload: boolean;
	onShowable: (id: string) => void;
	onReady: () => void;
}) {
	const videoRef = useRef<HTMLVideoElement>(null);

	useEffect(() => {
		const video = videoRef.current;
		if (!video) return;

		if (isActive) {
			video.currentTime = 0;
			video.play().catch(() => {});
			if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA)
				onShowable(id);
		} else {
			video.pause();
		}
	}, [isActive, id, onShowable]);

	return (
		<video
			ref={videoRef}
			src={src}
			loop
			muted
			playsInline
			preload={isActive || preload ? "auto" : "none"}
			onLoadedData={isActive ? () => onShowable(id) : undefined}
			onCanPlay={isActive ? () => onShowable(id) : undefined}
			onCanPlayThrough={isActive ? onReady : undefined}
			className="absolute inset-0 h-full w-full object-cover"
		/>
	);
}

function SelectorPill({
	label,
	active,
	onClick,
}: {
	label: string;
	active: boolean;
	onClick: () => void;
}) {
	return (
		<motion.button
			type="button"
			onClick={onClick}
			className={`inline-flex cursor-pointer items-center justify-center whitespace-nowrap border py-2 text-sm ${
				active
					? "border-foreground bg-foreground/90 text-background/80"
					: "border-foreground/20 bg-foreground/5 text-foreground/80 hover:border-foreground/30 hover:bg-foreground/10"
			}`}
			animate={{
				paddingLeft: active ? 22 : 16,
				paddingRight: active ? 22 : 16,
			}}
			transition={{ duration: 0.2, ease: "easeOut" }}
		>
			{label}
		</motion.button>
	);
}

export function ProductDemo() {
	const { i18n } = useLingui();
	const [activeOption, setActiveOption] = useState(DEMO_OPTIONS[0]?.id ?? "");
	const active = DEMO_OPTIONS.find((option) => option.id === activeOption);
	const [shownVideo, setShownVideo] = useState(activeOption);
	const [preloadAll, setPreloadAll] = useState(false);

	return (
		<div className="relative w-full overflow-hidden rounded-lg">
			<AnimatePresence initial={false}>
				{active && (
					<motion.div
						key={active.id}
						className="absolute inset-0"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={FADE}
					>
						<MeshGradient
							colors={active.colors}
							className="absolute inset-0 h-full w-full"
						/>
					</motion.div>
				)}
			</AnimatePresence>

			<div className="relative flex flex-col gap-4 p-4">
				<div
					className="relative w-full overflow-hidden rounded-lg"
					style={{ aspectRatio: "1728/1080" }}
				>
					{DEMO_OPTIONS.map((option) => (
						<motion.div
							key={option.id}
							className="absolute -inset-px"
							initial={false}
							animate={{ opacity: shownVideo === option.id ? 1 : 0 }}
							transition={FADE}
						>
							<DemoVideo
								id={option.id}
								src={option.videoPath}
								isActive={activeOption === option.id}
								preload={preloadAll}
								onShowable={setShownVideo}
								onReady={() => setPreloadAll(true)}
							/>
						</motion.div>
					))}
				</div>

				<div className="flex items-center gap-2 overflow-x-auto">
					{DEMO_OPTIONS.map((option) => (
						<SelectorPill
							key={option.id}
							label={i18n._(option.label)}
							active={activeOption === option.id}
							onClick={() => setActiveOption(option.id)}
						/>
					))}
				</div>
			</div>
		</div>
	);
}
