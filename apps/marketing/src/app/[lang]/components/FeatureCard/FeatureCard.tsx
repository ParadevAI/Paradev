import type { ReactNode } from "react";
import { AmbientField } from "../AmbientField";
import { PlayOnView } from "../PlayOnView";

const BACKDROPS = {
	ember: "bg-[url(/vision/factory/ember.webp)]",
	ink: "bg-[url(/vision/factory/ink.webp)]",
};

interface FeatureCardProps {
	title: ReactNode;
	description: ReactNode;
	backdrop?: keyof typeof BACKDROPS;
	className?: string;
	children: ReactNode;
}

export function FeatureCard({
	title,
	description,
	backdrop,
	className = "",
	children,
}: FeatureCardProps) {
	return (
		<PlayOnView
			as="article"
			className={`play-card group relative flex min-w-0 flex-col overflow-hidden rounded-[14px] ${backdrop ? `bg-cover bg-center text-white ${BACKDROPS[backdrop]}` : "border border-border bg-muted"} ${className}`}
		>
			{backdrop && (
				<AmbientField variant={backdrop} className="absolute inset-0" />
			)}
			<div className="relative px-5 pt-5 sm:px-6 sm:pt-[1.375rem]">
				<h3 className="text-lg leading-snug tracking-[-0.014em]">{title}</h3>
				<p
					className={`mt-1 max-w-[31rem] text-pretty text-sm leading-normal ${backdrop ? "text-white/75" : "text-muted-foreground"}`}
				>
					{description}
				</p>
			</div>
			<div
				aria-hidden
				className="relative flex min-h-0 flex-1 flex-col select-none"
			>
				{children}
			</div>
		</PlayOnView>
	);
}
