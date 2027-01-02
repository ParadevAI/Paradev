"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { useReducedMotion } from "framer-motion";
import { ArrowUpRight, GitPullRequest, Link2, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";

const url = "https://paradev.com";
const pullRequest = { number: "8019" };

export function LinkExample({ compare }: { compare: boolean }) {
	const { t } = useLingui();
	const suffix = t({ message: "is live." });
	const reducedMotion = useReducedMotion();
	const [before, setBefore] = useState(false);
	const [typed, setTyped] = useState<number | null>(null);
	const linked = !compare || before;

	useEffect(() => {
		if (typed === null) return;
		const next = reducedMotion || typed + 1 >= suffix.length ? null : typed + 1;
		const timer = window.setTimeout(
			() => setTyped(next),
			typed === -1 ? 220 : typed === 0 ? 550 : 95,
		);
		return () => window.clearTimeout(timer);
	}, [typed, suffix, reducedMotion]);

	return (
		<>
			<div className="flex min-h-40 flex-col justify-center gap-3 px-5 py-6 @sm:min-h-44 @sm:px-10">
				<p className="font-semibold text-2xl text-neutral-100 tracking-tight @sm:text-[28px]">
					<Trans>Notes</Trans>
				</p>
				<p className="text-[clamp(1rem,4.5cqw,1.5rem)] text-neutral-100 leading-relaxed tracking-tight">
					<span className="sr-only" aria-live="polite" aria-atomic="true">
						{typed === null && (
							<>
								<Trans>Link</Trans> {url} {!linked && <Trans>Plain text</Trans>}{" "}
								{suffix}
							</>
						)}
					</span>
					<span aria-hidden="true">
						{typed !== -1 && (
							<>
								<span className="text-[#85baff] underline underline-offset-4">
									{url}
								</span>
								<span
									className={
										linked
											? "bg-blue-400/15 text-[#85baff] underline underline-offset-4"
											: undefined
									}
								>
									{" "}
									{typed === null ? suffix : suffix.slice(0, typed)}
								</span>
							</>
						)}
						<span className="ml-px inline-block h-[1.15em] w-0.5 translate-y-[0.2em] bg-neutral-100" />
					</span>
				</p>
			</div>
			<div className="flex flex-wrap items-center justify-between gap-2 border-white/10 border-t bg-white/[0.02] px-3 py-3 @xs:px-5">
				{compare ? (
					<>
						<a
							href={`${COMPANY.GITHUB_URL}/pull/${pullRequest.number}`}
							target="_blank"
							rel="noopener noreferrer"
							className="inline-flex min-h-9 items-center gap-1.5 rounded-sm font-medium hover:text-white hover:underline hover:underline-offset-4"
						>
							<GitPullRequest className="size-4 text-violet-300" />
							<span className="@max-sm:sr-only">
								<Trans>Open PR #{pullRequest.number}</Trans>
							</span>
							<span aria-hidden="true" className="@sm:hidden">
								#{pullRequest.number}
							</span>
							<ArrowUpRight className="hidden size-3.5 text-neutral-400 @xs:block" />
						</a>
						<div className="flex rounded-lg border border-white/10 bg-black/25 p-0.5">
							{[true, false].map((value) => (
								<button
									key={String(value)}
									type="button"
									aria-pressed={before === value}
									onClick={() => setBefore(value)}
									className="min-h-8 rounded-md px-1.5 font-medium text-neutral-400 transition-colors hover:text-white aria-pressed:bg-white/15 aria-pressed:text-white @xs:px-3"
								>
									{value ? <Trans>Before</Trans> : <Trans>After</Trans>}
								</button>
							))}
						</div>
					</>
				) : (
					<>
						<span className="flex items-center gap-2 text-[#85baff]">
							<Link2 className="size-4" />
							<Trans>Link</Trans>
						</span>
						<button
							type="button"
							onClick={() => setTyped(reducedMotion ? 0 : -1)}
							className="flex min-h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.06] px-3 font-medium transition-colors hover:bg-white/10 hover:text-white"
						>
							<RotateCcw className="size-3.5" />
							<Trans>Replay</Trans>
						</button>
					</>
				)}
			</div>
		</>
	);
}
