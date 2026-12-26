import { useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { Check, ChevronDown, Copy } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import {
	type TableCopyFormat,
	tableClipboardText,
} from "../../../../../../utils/tableClipboard";

const COPIED_MS = 1500;

export function TableCopyActions({
	table,
}: {
	table: RefObject<HTMLTableElement | null>;
}) {
	const { t } = useLingui();
	const markdownLabel = t({ message: "Copy as Markdown" });
	const menuLabel = t({ message: "Choose copy format" });
	const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
		},
		[],
	);

	const copy = async (format: TableCopyFormat) => {
		const element = table.current;
		if (!element) return;
		try {
			await navigator.clipboard.writeText(tableClipboardText(element, format));
			setOutcome("copied");
		} catch (error) {
			console.error("[chat] table copy failed", error);
			setOutcome("failed");
		}
		if (timer.current) clearTimeout(timer.current);
		timer.current = setTimeout(() => setOutcome(null), COPIED_MS);
	};

	return (
		<div className="mt-1 flex w-fit items-stretch rounded-md border border-border text-muted-foreground text-xs">
			<button
				aria-label={outcome === null ? markdownLabel : undefined}
				aria-live="polite"
				className={cn(
					"flex items-center gap-1.5 rounded-s-md px-2 py-1 hover:bg-foreground/5 hover:text-foreground",
					outcome === "copied" && "text-foreground",
					outcome === "failed" && "text-destructive",
				)}
				onClick={() => copy("markdown")}
				title={markdownLabel}
				type="button"
			>
				{outcome === "copied" ? (
					<Check className="size-3.5" />
				) : (
					<Copy className="size-3.5" />
				)}
				{outcome === "copied"
					? t({ message: "Copied" })
					: outcome === "failed"
						? t({ message: "Copy failed" })
						: t({ message: "Copy" })}
			</button>
			<DropdownMenu>
				<DropdownMenuTrigger
					aria-label={menuLabel}
					className="flex items-center rounded-e-md border-border border-s px-1.5 hover:bg-foreground/5 hover:text-foreground data-[state=open]:bg-foreground/5"
					title={menuLabel}
				>
					<ChevronDown className="size-3.5" />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start">
					<DropdownMenuItem onSelect={() => copy("markdown")}>
						{markdownLabel}
					</DropdownMenuItem>
					<DropdownMenuItem onSelect={() => copy("csv")}>
						{t({ message: "Copy as CSV" })}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}
