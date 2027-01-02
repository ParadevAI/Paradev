import type { CSSProperties } from "react";
import { headlineWidthInEm } from "./utils/headlineWidthInEm";

interface HeroHeadlineProps {
	lines: [lead: string, emphasis: string];
}

export function HeroHeadline({ lines }: HeroHeadlineProps) {
	return (
		<div className="@container min-w-0">
			<h1
				className="headline-rise font-light text-[min(5.25rem,calc(100cqi/var(--headline-em)))] text-foreground leading-none tracking-[-0.04em]"
				style={{ "--headline-em": headlineWidthInEm(lines) } as CSSProperties}
			>
				{lines.map((line, index) => (
					<span key={line} className="block whitespace-nowrap">
						<span className="headline-rise-clip">
							<span
								className="headline-rise-line"
								style={{ animationDelay: `${index * 120}ms` }}
							>
								{line}
							</span>
						</span>{" "}
					</span>
				))}
			</h1>
		</div>
	);
}
