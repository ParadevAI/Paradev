"use client";

import { Trans } from "@lingui/react/macro";
import { AnimatePresence, MotionConfig, m } from "framer-motion";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { EmberDot } from "../../../EmberDot";
import { Panel } from "../../../Panel";

const QUEUE = [
	{ number: "#484", title: "Keep what they typed" },
	{ number: "#486", title: "Fix export on Safari 18" },
	{ number: "#491", title: "Stream large exports" },
	{ number: "#497", title: "Update date-fns" },
];

const NEXT_CARD_MS = 1100;

export function ApprovalCard({ className = "" }: { className?: string }) {
	const [index, setIndex] = useState(0);
	const [merged, setMerged] = useState(false);
	const item = QUEUE[index % QUEUE.length] ?? QUEUE[0];

	useEffect(() => {
		if (!merged) return;
		const timer = setTimeout(() => {
			setMerged(false);
			setIndex((current) => current + 1);
		}, NEXT_CARD_MS);
		return () => clearTimeout(timer);
	}, [merged]);

	return (
		<MotionConfig reducedMotion="user">
			<div className={`${className} grid min-w-[14.625rem]`}>
				<Panel className="col-start-1 row-start-1 translate-y-3 scale-[0.88] opacity-50" />
				<Panel className="col-start-1 row-start-1 translate-y-1.5 scale-[0.94] opacity-80" />
				<AnimatePresence initial={false} mode="popLayout">
					<m.div
						key={index}
						className="relative col-start-1 row-start-1"
						initial={{ opacity: 0, y: 10, scale: 0.95 }}
						animate={{ opacity: 1, y: 0, scale: 1 }}
						exit={{ opacity: 0, x: 48, rotate: 3 }}
						transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
					>
						<Panel className="px-3.5 pt-3.5 pb-3 whitespace-nowrap">
							<div className="flex items-center justify-between text-[0.8125rem]">
								<span className="flex items-center gap-2 text-ember-ink">
									<EmberDot />
									<Trans>Waiting for you</Trans>
								</span>
								<span className="font-mono text-xs text-muted-foreground">
									{item?.number}
								</span>
							</div>
							<p className="mt-2 mb-2.5">{item?.title}</p>
							<div className="flex items-center justify-between gap-4">
								<span className="flex items-center gap-1.5 text-[0.8125rem] text-leaf">
									<Check strokeWidth={1.5} className="size-3.5" />
									<Trans>5 checks passed</Trans>
								</span>
								<button
									type="button"
									onClick={() => setMerged(true)}
									aria-disabled={merged}
									className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-sm text-white transition-[background-color,scale] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 ${merged ? "bg-leaf" : "bg-ink hover:bg-ember"}`}
								>
									{merged ? (
										<>
											<Check strokeWidth={2} className="size-3.5" />
											<Trans>Merged</Trans>
										</>
									) : (
										<Trans>Merge</Trans>
									)}
								</button>
							</div>
						</Panel>
					</m.div>
				</AnimatePresence>
			</div>
		</MotionConfig>
	);
}
