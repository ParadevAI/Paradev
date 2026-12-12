"use client";

import { Trans } from "@lingui/react/macro";
import { m, useInView } from "framer-motion";
import { useRef } from "react";
import { LuClock, LuGitPullRequestDraft } from "react-icons/lu";
import { SiSentry } from "react-icons/si";
import { DemoWindow } from "../DemoWindow";

const CHIP =
	"inline-flex h-5 items-center rounded-[5px] bg-foreground/[0.08] px-1.5 text-foreground";
const TRIGGER = "flex min-h-9 items-center gap-2 px-2.5 text-muted-foreground";

export function AutomationsDemo() {
	const ref = useRef<HTMLDivElement>(null);
	const isInView = useInView(ref, { once: true, margin: "-100px" });

	return (
		<DemoWindow
			windowRef={ref}
			inView={isInView}
			className="w-full max-w-md gap-4 p-5"
		>
			<div className="flex items-center gap-2.5">
				<span className="text-[15px] font-medium text-foreground">
					<Trans>Fix production bugs</Trans>
				</span>
				<span className="flex h-3.5 w-6 items-center justify-end rounded-full bg-emerald-600/80 p-0.5">
					<span className="size-2.5 rounded-full bg-white" />
				</span>
			</div>

			<div className="rounded-lg bg-paper/60 py-1 ring-1 ring-foreground/10 shadow-xs">
				<div className={TRIGGER}>
					<SiSentry className="size-3.5 shrink-0 text-cobalt" />
					<span>
						<Trans>
							Sentry issue created in <span className={CHIP}>web</span>
						</Trans>
					</span>
				</div>
				<div className={TRIGGER}>
					<LuClock className="size-3.5 shrink-0 text-cobalt" />
					<span>
						<Trans>
							Every day at <span className={CHIP}>9:00 AM</span>
						</Trans>
					</span>
				</div>
			</div>

			<m.div
				className="-mt-4 flex flex-col items-start"
				initial={{ opacity: 0, y: 6 }}
				animate={isInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
				transition={{ duration: 0.4, delay: 0.6 }}
			>
				<span className="ml-[17px] h-5 w-px bg-foreground/15" />
				<div className="flex min-h-10 w-full items-center gap-2 rounded-lg bg-emerald-50 px-2.5">
					<LuGitPullRequestDraft className="size-4 shrink-0 text-muted-foreground" />
					<span className="text-foreground">
						<Trans>Draft PR #2841</Trans>
					</span>
					<span className="ml-auto font-mono text-[12px] tabular-nums">
						<span className="text-emerald-700">+24</span>{" "}
						<span className="text-red-700">−3</span>
					</span>
				</div>
			</m.div>
		</DemoWindow>
	);
}
