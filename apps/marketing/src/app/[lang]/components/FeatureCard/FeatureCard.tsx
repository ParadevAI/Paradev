import type { ReactNode } from "react";
import { PlayOnView } from "../PlayOnView";

const TONES = {
	concrete: "bg-concrete",
	fog: "bg-fog",
	ink: "bg-ink text-white",
};

interface FeatureCardProps {
	title: ReactNode;
	description: ReactNode;
	tone?: keyof typeof TONES;
	className?: string;
	children: ReactNode;
}

export function FeatureCard({
	title,
	description,
	tone = "concrete",
	className = "",
	children,
}: FeatureCardProps) {
	return (
		<PlayOnView
			as="article"
			className={`play-card flex min-w-0 flex-col border border-ink bg-card ${className}`}
		>
			<div
				aria-hidden
				className={`relative flex h-[21.25rem] flex-col overflow-hidden border-b border-ink select-none 2xl:h-[24rem] ${TONES[tone]}`}
			>
				{children}
			</div>
			<div className="px-5 pt-5 pb-6 sm:px-[1.375rem]">
				<h3 className="text-2xl leading-tight font-medium tracking-[-0.035em]">
					{title}
				</h3>
				<p className="mt-1.5 max-w-[25rem] text-pretty text-[0.9375rem] leading-[1.4] text-muted-foreground">
					{description}
				</p>
			</div>
		</PlayOnView>
	);
}
