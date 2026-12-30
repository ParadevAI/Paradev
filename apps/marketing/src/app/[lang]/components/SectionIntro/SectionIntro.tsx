import type { ReactNode } from "react";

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
		<div
			className={
				centered
					? "text-center"
					: "mb-9 grid items-end gap-5 lg:grid-cols-[1fr_24.8rem]"
			}
		>
			<div>
				<p className="mb-3.5 text-sm">{eyebrow}</p>
				<h2 className="display-heading">{title}</h2>
			</div>
			{children && (
				<p
					className={`text-[1.0625rem] leading-normal tracking-[-0.012em] text-muted-foreground ${centered ? "mx-auto mt-4 max-w-[46rem] text-balance" : "pb-1 text-pretty"}`}
				>
					{children}
				</p>
			)}
		</div>
	);
}
