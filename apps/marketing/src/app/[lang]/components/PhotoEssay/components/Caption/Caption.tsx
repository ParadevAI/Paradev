import type { ReactNode } from "react";
import { CAPTION_TYPE } from "../../constants";

interface CaptionProps {
	title: ReactNode;
	children: ReactNode;
	footer?: ReactNode;
	className?: string;
}

export function Caption({
	title,
	children,
	footer,
	className = "",
}: CaptionProps) {
	return (
		<figcaption className={`${CAPTION_TYPE} ${className}`}>
			<div className="max-w-[22em] text-pretty text-muted-foreground">
				<h2 className="inline font-semibold text-foreground">{title}</h2>{" "}
				<p className="inline">{children}</p>
			</div>
			{footer && (
				<div className="mt-5 text-base tracking-normal lg:mt-7">{footer}</div>
			)}
		</figcaption>
	);
}
