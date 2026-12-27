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
	copyTable,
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
	const tableLabel = t({ message: "Copy table" });
	const menuLabel = t({ message: "Choose copy format" });
	const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
		},
		[],
	);

	const copy = async (format: TableCopyFormat | "table") => {
		const element = table.current;
		if (!element) return;
		try {
			if (format === "table") await copyTable(element);
			else
				await navigator.clipboard.writeText(
					tableClipboardText(element, format),
				);
			setOutcome("copied");
		} catch (error) {
			console.error("[chat] table copy failed", error);
			setOutcome("failed");
		}
		if (timer.current) clearTimeout(timer.current);
		timer.current = setTimeout(() => setOutcome(null), COPIED_MS);
	};

	return (
		<div className="mt-1 flex w-fit items-stretch text-muted-foreground/60 text-xs">
			<button
				aria-label={outcome === null ? tableLabel : undefined}
				aria-live="polite"
				data-copy-outcome={outcome}
				className={cn(
					"flex items-center gap-1.5 rounded px-1.5 py-1 transition-colors hover:bg-secondary hover:text-foreground",
					outcome === "copied" && "text-foreground",
					outcome === "failed" && "text-destructive",
				)}
				onClick={() => copy("table")}
				title={tableLabel}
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
					className="flex items-center rounded px-0.5 transition-colors hover:bg-secondary hover:text-foreground data-[state=open]:bg-secondary data-[state=open]:text-foreground"
					title={menuLabel}
				>
					<ChevronDown className="size-3 opacity-60" />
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
