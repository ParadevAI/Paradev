import type { ReactNode } from "react";
import { PlayOnView, playStep } from "../PlayOnView";

interface SectionIntroProps {
	eyebrow: ReactNode;
	title: ReactNode;
	children?: ReactNode;
	centered?: boolean;
}

export function SectionIntro({
	eyebrow,
	title,
	children,
	centered = false,
}: SectionIntroProps) {
	return (
		<PlayOnView
			className={
				centered
					? "text-center"
					: "mb-9 grid items-end gap-5 lg:grid-cols-[1fr_24.8rem]"
			}
		>
			<div>
				<p className="play-step mb-3.5 text-sm">{eyebrow}</p>
				<h2 className="play-step display-heading" style={playStep(1)}>
					{title}
				</h2>
			</div>
			{children && (
				<p
					style={playStep(2)}
					className={`play-step text-[1.0625rem] leading-normal tracking-[-0.012em] text-muted-foreground ${centered ? "mx-auto mt-4 max-w-[46rem] text-balance" : "pb-1 text-pretty"}`}
				>
					{children}
				</p>
			)}
		</PlayOnView>
	);
}
