"use client";

import { MotionConfig, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { LeftSidebar } from "./components/LeftSidebar";
import { MainPanel } from "./components/MainPanel";
import { PagePopup } from "./components/PagePopup";
import { RightSidebar } from "./components/RightSidebar";
import { TabBar } from "./components/TabBar";
import { PAGE_PHASE_MS, PAGE_PHASES } from "./constants";
import { useLoopPhase } from "./hooks/useLoopPhase";
import type { AppMockupProps } from "./types";

export type { ActiveDemo } from "./types";

// The mockup is laid out at a fixed app-window size and scaled to fit its
// container, so type and chrome stay proportional like a real screenshot
const DESKTOP_WIDTH = 1260;
const COMPACT_WIDTH = 666;
const DESIGN_HEIGHT = 748;

export function AppMockup({
	activeDemo = "Cloud Workspaces",
	playing = true,
}: AppMockupProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(0);
	const compact = width > 0 && width < 700;
	const designWidth = compact ? COMPACT_WIDTH : DESKTOP_WIDTH;
	const isPages = activeDemo === "Publish Pages";
	const prefersReducedMotion = useReducedMotion() ?? false;
	const [reducedMotion, setReducedMotion] = useState(false);
	useEffect(() => {
		setReducedMotion(prefersReducedMotion);
	}, [prefersReducedMotion]);
	const loopedPhase =
		PAGE_PHASES[
			useLoopPhase(isPages && playing && !reducedMotion, PAGE_PHASE_MS)
		] ?? "published";
	const pagePhase = reducedMotion ? "revised" : loopedPhase;

	useEffect(() => {
		const el = containerRef.current;
		if (!el) return;
		const observer = new ResizeObserver(() => {
			setWidth(el.clientWidth);
		});
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	return (
		<MotionConfig reducedMotion="user">
			<div
				ref={containerRef}
				className="paper relative w-full overflow-hidden rounded-xl bg-[#efefeb] ring-1 ring-foreground/15"
				style={{ aspectRatio: `${designWidth}/${DESIGN_HEIGHT}` }}
			>
				<div
					className="absolute left-0 top-0 origin-top-left"
					style={{
						width: designWidth,
						height: DESIGN_HEIGHT,
						transform: `scale(${width / designWidth})`,
					}}
				>
					<div className="flex h-full pr-1 font-[450] text-[13px] leading-5 [&_svg[fill=none]]:stroke-[1.5]">
						{!compact && <LeftSidebar activeDemo={activeDemo} />}
						<div className="flex min-w-0 flex-1 flex-col gap-1 py-1 pl-1">
							<TabBar activeDemo={activeDemo} />
							<MainPanel
								activeDemo={activeDemo}
								pagePhase={pagePhase}
								playing={playing}
							/>
						</div>
						{!compact && (
							<div className="flex py-1">
								<RightSidebar activeDemo={activeDemo} />
							</div>
						)}
					</div>

					{isPages && <PagePopup visible phase={pagePhase} />}
				</div>
			</div>
		</MotionConfig>
	);
}
