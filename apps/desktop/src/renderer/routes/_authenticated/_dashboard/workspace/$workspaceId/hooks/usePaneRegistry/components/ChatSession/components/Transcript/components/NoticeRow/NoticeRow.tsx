import type { Notice } from "@superset/chat/protocol";
import { cn } from "@superset/ui/utils";
import { BreakAtSeparators } from "../BreakAtSeparators";

export function NoticeRow({ item }: { item: Notice }) {
	return (
		<div
			className={cn(
				"break-words text-xs",
				item.noticeKind === "error"
					? "text-destructive"
					: "text-muted-foreground",
			)}
		>
			<BreakAtSeparators text={item.text ?? item.noticeKind} />
		</div>
	);
}
