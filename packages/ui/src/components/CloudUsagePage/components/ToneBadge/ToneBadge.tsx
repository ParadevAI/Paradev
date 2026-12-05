import type { ReactNode } from "react";
import { cn } from "../../../../lib/utils";
import { Badge } from "../../../ui/badge";
import type { Tone } from "../../constants";

/** Exceptions get a badge; a quiet state is plain text, so the one that matters stands out. */
export function ToneBadge({
	tone,
	children,
}: {
	tone: Tone;
	children: ReactNode;
}) {
	if (tone === "warn") return <Badge variant="warning">{children}</Badge>;
	if (tone === "bad") return <Badge variant="destructive">{children}</Badge>;
	return (
		<span
			className={cn(
				"whitespace-nowrap",
				tone === "idle" && "text-muted-foreground",
			)}
		>
			{children}
		</span>
	);
}
