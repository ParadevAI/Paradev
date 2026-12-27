import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@superset/ui/utils";
import type { ComponentProps } from "react";
import { AccountRow } from "../AccountRow";

export function SortableAccountRow(
	props: Omit<ComponentProps<typeof AccountRow>, "dragHandle">,
) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({ id: props.account.accountKey });

	return (
		<div
			ref={setNodeRef}
			style={{ transform: CSS.Translate.toString(transform), transition }}
			className={cn(
				"border-t bg-background first:border-t-0",
				isDragging && "relative z-10 shadow-md",
			)}
		>
			<AccountRow {...props} dragHandle={{ ...attributes, ...listeners }} />
		</div>
	);
}
