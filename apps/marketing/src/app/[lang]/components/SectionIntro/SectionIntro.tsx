import type { ReactNode } from "react";

interface SectionIntroProps {
	title: ReactNode;
	children: ReactNode;
}

export function SectionIntro({ title, children }: SectionIntroProps) {
	return (
		<div className="grid gap-x-20 gap-y-4 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-end">
			<h2 className="max-w-[22ch] text-balance font-light text-3xl text-foreground leading-[1.1] tracking-[-0.03em] sm:text-4xl lg:text-5xl">
				{title}
			</h2>
			<p className="max-w-[36rem] text-pretty text-base text-muted-foreground leading-relaxed">
				{children}
			</p>
		</div>
	);
}
