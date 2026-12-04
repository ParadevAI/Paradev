import { CommandPrimitive } from "@superset/ui/command";
import type { ReactNode } from "react";
import { FileIcon } from "renderer/lib/fileIcons";

interface FileResultItemProps {
	value: string;
	relativePath: string;
	onSelect: () => void;
	/** Follows the path, for a match's line number. */
	detail?: string;
	/** A second row under the path, for the matched line itself. */
	preview?: ReactNode;
}

export function FileResultItem({
	value,
	relativePath,
	onSelect,
	detail,
	preview,
}: FileResultItemProps) {
	const fileName = relativePath.split("/").at(-1) ?? relativePath;

	return (
		<CommandPrimitive.Item
			value={value}
			onSelect={onSelect}
			className="group data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg:not([class*='text-'])]:text-muted-foreground relative flex cursor-default flex-col gap-0.5 rounded-sm px-2 py-2 text-sm outline-hidden select-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
		>
			<div className="flex w-full items-center gap-2">
				<FileIcon fileName={fileName} className="size-3.5 shrink-0" />
				<span className="max-w-[60%] shrink-0 truncate font-medium">
					{fileName}
				</span>
				<span className="min-w-0 flex-1 truncate text-muted-foreground text-xs">
					{relativePath}
					{detail}
				</span>
				<kbd className="ml-auto hidden shrink-0 text-xs text-muted-foreground group-data-[selected=true]:block">
					↵
				</kbd>
			</div>
			{preview}
		</CommandPrimitive.Item>
	);
}
