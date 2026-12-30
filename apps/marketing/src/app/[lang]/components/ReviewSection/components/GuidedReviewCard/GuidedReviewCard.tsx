import { Trans } from "@lingui/react/macro";
import { Check } from "lucide-react";
import { type DiffLine, DiffLines } from "../../../DiffLines";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const CHAPTERS = [
	{ name: "The bug", done: true },
	{ name: "Stop the reset", done: true },
	{ name: "Show the error", current: true },
	{ name: "Test it" },
];

const CHAPTER_DIFF: DiffLine[] = [
	{ number: 58, text: "async function onSubmit(values) {" },
	{ number: 59, text: "  const res = await signUp(values)" },
	{ number: 60, text: "  reset()", change: "remove" },
	{ number: 60, text: "  setErrors(res.fields)", change: "add" },
	{ number: 61, text: "  focus(res.fields[0])", change: "add" },
	{ number: 62, text: "}" },
];

export function GuidedReviewCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="fog"
			title={<Trans>Guided review</Trans>}
			description={
				<Trans>
					Read a large change one chapter at a time. Each one explains a single
					idea and shows only the code behind it.
				</Trans>
			}
		>
			<Panel className="mt-7 ml-5 flex flex-1 border-r-0 border-b-0 sm:ml-[1.625rem]">
				<div className="hidden w-[11rem] lg:w-[13rem] shrink-0 border-r border-ink sm:block">
					<p className="flex h-[2.625rem] items-center border-b border-ink px-3 text-[0.8125rem] font-semibold whitespace-nowrap">
						Keep what they typed
					</p>
					{CHAPTERS.map((chapter, index) => (
						<div
							key={chapter.name}
							className={`border-b border-ink ${chapter.current ? "bg-ink text-white" : ""}`}
						>
							<p
								style={playStep(1 + index)}
								className="play-step flex h-[2.625rem] items-center gap-2.5 px-3 text-[0.8125rem]"
							>
								<span
									className={chapter.current ? "" : "text-muted-foreground"}
								>
									{index + 1}
								</span>
								<span className="flex-1">{chapter.name}</span>
								{chapter.done && <Check strokeWidth={2} className="size-4" />}
							</p>
						</div>
					))}
					<p className="px-3 pt-4 text-xs text-muted-foreground">
						12 generated files hidden
					</p>
				</div>
				<div className="min-w-0 flex-1">
					<p className="border-b border-ink px-4 py-3">
						The server now says which field failed. The form reads that and
						points to it.
					</p>
					<p className="px-4 pt-2.5 pb-1.5 text-[0.8125rem] font-semibold">
						SignUpForm.tsx
					</p>
					<DiffLines step={5} lines={CHAPTER_DIFF} />
				</div>
			</Panel>
		</FeatureCard>
	);
}
