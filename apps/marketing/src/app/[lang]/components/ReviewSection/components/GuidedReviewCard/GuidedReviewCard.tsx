import { Trans } from "@lingui/react/macro";
import { Check } from "lucide-react";
import { type DiffLine, DiffLines } from "../../../DiffLines";
import { FeatureCard } from "../../../FeatureCard";
import { playStep } from "../../../PlayOnView";

const CHAPTERS = [
	{ name: "The bug", done: true },
	{ name: "Stop the reset", done: true },
	{ name: "Show the error", current: true },
	{ name: "Test it" },
];

const CHAPTER_DIFF: DiffLine[] = [
	{ text: "const res = await signUp(values)" },
	{ text: "reset()", change: "remove" },
	{ text: "setErrors(res.fields)", change: "add" },
	{ text: "focus(firstError(res.fields))", change: "add" },
	{ text: "return" },
];

export function GuidedReviewCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			backdrop="ink"
			className={className}
			title={<Trans>Guided review</Trans>}
			description={
				<Trans>
					Read a large change one chapter at a time. Each explains one idea and
					shows only the code behind it.
				</Trans>
			}
		>
			<div className="mt-7 ml-5 flex flex-1 overflow-hidden rounded-tl-xl bg-card text-sm text-foreground sm:ml-6">
				<div className="hidden w-[13.25rem] shrink-0 border-r border-border bg-muted/80 px-2.5 py-3.5 sm:block">
					<p className="px-2.5 pb-2 text-[0.8125rem] text-muted-foreground">
						4 chapters
					</p>
					{CHAPTERS.map((chapter, index) => (
						<div
							key={chapter.name}
							style={playStep(1 + index)}
							className={`play-step flex h-[2.375rem] items-center gap-2.5 rounded-lg px-2.5 ${chapter.current ? "bg-card shadow-[0_1px_2px_#1f1f1c14]" : "text-muted-foreground"}`}
						>
							<span className="font-mono text-[0.8125rem]">{index + 1}</span>
							<span className="flex-1">{chapter.name}</span>
							{chapter.done && (
								<Check strokeWidth={1.5} className="size-3.5 text-leaf" />
							)}
						</div>
					))}
					<p className="px-2.5 pt-4 text-[0.8125rem] text-muted-foreground">
						12 generated files hidden
					</p>
				</div>
				<div className="min-w-0 flex-1 pb-6">
					<p className="px-5 pt-[1.125rem] pb-3.5 text-[0.9375rem]">
						The server now says which field failed. The form reads that and
						points to it.
					</p>
					<p className="mb-1.5 border-border border-y bg-[#faf9f6] px-[1.125rem] py-2 font-mono text-[0.8125rem] text-muted-foreground">
						SignUpForm.tsx
					</p>
					<DiffLines step={5} lines={CHAPTER_DIFF} />
				</div>
			</div>
		</FeatureCard>
	);
}
