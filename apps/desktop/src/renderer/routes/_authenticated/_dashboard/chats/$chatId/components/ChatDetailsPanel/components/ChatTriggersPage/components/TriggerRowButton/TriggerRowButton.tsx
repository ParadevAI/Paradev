import { cn } from "@superset/ui/utils";
import type { IconType } from "react-icons";

interface TriggerRowButtonProps {
	icon: IconType;
	title: string;
	/** Short facts under the title, joined with a dot. */
	details: (string | null | undefined | false)[];
	isMuted?: boolean;
	onOpen: () => void;
}

/** What a row of the Triggers page shows; a click opens its events. */
export function TriggerRowButton({
	icon: Icon,
	title,
	details,
	isMuted = false,
	onOpen,
}: TriggerRowButtonProps) {
	const line = details.filter(Boolean).join(" · ");
	return (
		<button
			type="button"
			onClick={onOpen}
			className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left"
		>
			<span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-fill-selected">
				<Icon
					className={cn("size-4", isMuted && "opacity-50")}
					aria-hidden="true"
				/>
			</span>
			<span className="flex min-w-0 flex-1 flex-col">
				<span
					title={title}
					className={cn(
						"truncate font-medium text-sm",
						isMuted && "text-muted-foreground",
					)}
				>
					{title}
				</span>
				<span title={line} className="truncate text-muted-foreground text-xs">
					{line}
				</span>
			</span>
		</button>
	);
}
