"use client";

import { m, useInView } from "framer-motion";
import { useRef } from "react";
import { ShimmerText } from "@/app/[lang]/components/ShimmerText";
import { DemoWindow } from "../DemoWindow";

const WORKSPACE_ROWS = [
	{
		name: "fix-login",
		agent: "claude",
		state: "working",
		running: true,
	},
	{ name: "billing webhooks", agent: "codex", state: "review" },
	{ name: "speed up cold start", agent: "opencode", state: "ready" },
];

export function CliDemo() {
	const ref = useRef<HTMLDivElement>(null);
	const isInView = useInView(ref, { once: true, margin: "-100px" });

	return (
		<DemoWindow windowRef={ref} inView={isInView} className="w-full max-w-md">
			<div
				className="flex items-center gap-1.5 border-b border-foreground/10 bg-muted/30 px-4 py-3"
				aria-hidden
			>
				<span className="size-2.5 rounded-full bg-[#ff5f57]" />
				<span className="size-2.5 rounded-full bg-[#febc2e]" />
				<span className="size-2.5 rounded-full bg-[#28c840]" />
			</div>
			<div className="flex flex-col gap-2 p-3 sm:p-5 font-mono text-[12px] sm:text-[13px] leading-5">
				<div>
					<span className="text-foreground/60">❯</span>{" "}
					<span className="text-foreground">paradev ws create</span>{" "}
					<span className="text-muted-foreground">--name fix-login</span>
				</div>
				<m.div
					className="text-foreground/80"
					initial={{ opacity: 0 }}
					animate={isInView ? { opacity: 1 } : { opacity: 0 }}
					transition={{ duration: 0.3, delay: 0.25 }}
				>
					<span className="text-emerald-700">✓</span> workspace ready ·{" "}
					<span className="text-foreground/60">fix-login</span>
				</m.div>

				<m.div
					className="pt-2"
					initial={{ opacity: 0 }}
					animate={isInView ? { opacity: 1 } : { opacity: 0 }}
					transition={{ duration: 0.3, delay: 0.5 }}
				>
					<span className="text-foreground/60">❯</span>{" "}
					<span className="text-foreground">paradev ws list</span>
				</m.div>
				{WORKSPACE_ROWS.map((row, index) => (
					<m.div
						key={row.name}
						className="flex items-center gap-2 text-foreground/80"
						initial={{ opacity: 0 }}
						animate={isInView ? { opacity: 1 } : { opacity: 0 }}
						transition={{ duration: 0.3, delay: 0.65 + index * 0.12 }}
					>
						<span
							className={
								row.running ? "text-foreground/60" : "text-emerald-700"
							}
						>
							{row.running ? "●" : "✓"}
						</span>
						{row.running ? (
							<ShimmerText className="min-w-0 flex-1 truncate">
								{row.name}
							</ShimmerText>
						) : (
							<span className="min-w-0 flex-1 truncate">{row.name}</span>
						)}
						<span className="text-foreground/60">{row.agent}</span>
						<span className="w-14 text-right text-foreground/60">
							{row.state}
						</span>
					</m.div>
				))}
			</div>
		</DemoWindow>
	);
}
