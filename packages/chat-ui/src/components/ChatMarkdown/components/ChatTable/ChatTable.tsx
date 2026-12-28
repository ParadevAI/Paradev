import { Trans, useLingui } from "@lingui/react/macro";
import {
	Dialog,
	DialogContent,
	DialogTitle,
	DialogTrigger,
} from "@superset/ui/dialog";
import { Table } from "@superset/ui/table";
import { cn } from "@superset/ui/utils";
import { Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { RendererProps } from "../../ChatMarkdown";
import { TableCopyActions } from "./components/TableCopyActions";

import "./ChatTable.css";

export function ChatTable({
	node: _node,
	className,
	showCopyActions = true,
	...rest
}: RendererProps & { showCopyActions?: boolean }) {
	const { t } = useLingui();
	const tableRef = useRef<HTMLTableElement>(null);
	const expandedRef = useRef<HTMLTableElement>(null);
	const [wide, setWide] = useState(false);
	useEffect(() => {
		const table = tableRef.current;
		const container = table?.parentElement;
		if (!showCopyActions || !table || !container) return;
		const observer = new ResizeObserver(() => {
			setWide(container.scrollWidth > container.clientWidth);
		});
		observer.observe(table);
		observer.observe(container);
		return () => observer.disconnect();
	}, [showCopyActions]);
	const tableClass = cn(
		"text-[length:inherit]",
		typeof className === "string" && className,
	);
	const expand = t({ message: "Expand table" });
	return (
		<div className="chat-markdown-table mb-2 max-w-full">
			<Table {...rest} className={tableClass} ref={tableRef} />
			{showCopyActions && (
				<div className="chat-table-actions flex flex-wrap items-baseline gap-x-2">
					<TableCopyActions table={tableRef} />
					{wide && (
						<Dialog>
							<DialogTrigger
								className="inline-flex items-center gap-1 rounded p-1 text-muted-foreground text-xs hover:bg-secondary hover:text-foreground"
								title={expand}
							>
								<Maximize2 className="size-3.5" />
								{expand}
							</DialogTrigger>
							<DialogContent
								aria-describedby={undefined}
								className="grid-cols-[minmax(0,1fr)] sm:max-w-[min(95vw,90rem)]"
							>
								<DialogTitle>
									<Trans>Table</Trans>
								</DialogTitle>
								<Table
									{...rest}
									ref={expandedRef}
									containerClassName="max-h-[70vh] overflow-auto"
									className={cn(
										tableClass,
										"select-text [&_thead]:sticky [&_thead]:top-0 [&_thead]:bg-background",
									)}
								/>
								<TableCopyActions table={expandedRef} />
							</DialogContent>
						</Dialog>
					)}
				</div>
			)}
		</div>
	);
}
