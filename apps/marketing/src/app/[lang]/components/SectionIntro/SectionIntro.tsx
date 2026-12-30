import type { ReactNode } from "react";
import { PlayOnView, playStep } from "../PlayOnView";

export function SectionIntro({
	title,
	children,
}: {
	title: ReactNode;
	children: ReactNode;
}) {
	return (
		<PlayOnView className="mb-12 grid gap-5 lg:mb-[4.5rem] lg:grid-cols-[1fr_37%] lg:gap-8">
			<h2 className="play-step line-heading">{title}</h2>
			<p
				style={playStep(1)}
				className="play-step max-w-[27rem] text-pretty text-[1.0625rem] leading-[1.45] tracking-[-0.01em] text-muted-foreground lg:mt-2.5 2xl:text-xl"
			>
				{children}
			</p>
		</PlayOnView>
	);
}
