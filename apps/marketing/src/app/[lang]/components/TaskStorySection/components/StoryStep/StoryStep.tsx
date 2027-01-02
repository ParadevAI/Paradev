import { useLingui } from "@lingui/react/macro";
import type { CSSProperties, ReactNode } from "react";
import { StateGlyph } from "@/app/[lang]/components/StateGlyph";
import {
	StateTrack,
	type TrackSegment,
} from "@/app/[lang]/components/StateTrack";
import {
	type QuoteId,
	TestimonialQuote,
} from "@/app/[lang]/components/TestimonialQuote";
import { TrackRail } from "@/app/[lang]/components/TrackRail";
import {
	WORKSPACE_STATE_LABELS,
	type WorkspaceState,
} from "@/lib/workspace-states";

const SCREEN_SHARE = { "--track-unit": "1vw" } as CSSProperties;

interface StoryStepProps {
	track: TrackSegment[];
	states: WorkspaceState[];
	title: ReactNode;
	description: ReactNode;
	children: ReactNode;
	hideVisualOnPhones?: boolean;
	quote?: QuoteId;
}

export function StoryStep({
	track,
	states,
	title,
	description,
	children,
	hideVisualOnPhones,
	quote,
}: StoryStepProps) {
	const { t } = useLingui();

	return (
		<li>
			<TrackRail bleed>
				<span style={SCREEN_SHARE}>
					<StateTrack segments={track} />
				</span>
			</TrackRail>
			<div className="mx-auto grid max-w-7xl gap-x-20 gap-y-10 px-6 pt-8 pb-16 sm:px-8 sm:pb-20 lg:grid-cols-[25rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-y-8">
				<div>
					<p className="flex items-center gap-5 font-mono text-muted-foreground text-xs">
						{states.map((state) => (
							<span key={state} className="flex items-center gap-2.5">
								<StateGlyph state={state} />
								{t(WORKSPACE_STATE_LABELS[state])}
							</span>
						))}
					</p>
					<h3 className="mt-4 text-balance font-light text-2xl text-foreground leading-[1.15] tracking-[-0.025em] sm:text-3xl">
						{title}
					</h3>
					<p className="mt-3 text-pretty text-base text-muted-foreground leading-relaxed">
						{description}
					</p>
				</div>
				<div
					className={`min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 ${hideVisualOnPhones ? "max-sm:hidden" : ""}`}
				>
					{children}
				</div>
				{quote && (
					<div className="border-border border-t pt-6">
						<TestimonialQuote quote={quote} />
					</div>
				)}
			</div>
		</li>
	);
}
