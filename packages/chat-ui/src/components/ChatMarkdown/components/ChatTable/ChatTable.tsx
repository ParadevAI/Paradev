import { Table } from "@superset/ui/table";
import { cn } from "@superset/ui/utils";
import { useRef } from "react";
import type { RendererProps } from "../../ChatMarkdown";
import { TableCopyActions } from "./components/TableCopyActions";

export function ChatTable({
	node: _node,
	className,
	showCopyActions = true,
	...rest
}: RendererProps & { showCopyActions?: boolean }) {
	const tableRef = useRef<HTMLTableElement>(null);
	return (
		<div className="mb-2 max-w-full">
			<Table
				{...rest}
				className={cn(
					"text-[length:inherit]",
					typeof className === "string" && className,
				)}
				ref={tableRef}
			/>
			{showCopyActions && <TableCopyActions table={tableRef} />}
		</div>
	);
}
