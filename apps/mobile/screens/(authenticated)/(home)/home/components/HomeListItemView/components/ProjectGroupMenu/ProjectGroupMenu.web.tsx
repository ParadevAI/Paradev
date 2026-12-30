import { useLingui } from "@lingui/react/macro";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Text } from "@/components/ui/text";
import type { ProjectGroupMenuProps } from "./ProjectGroupMenu.types";

export function ProjectGroupMenu({
	canCreate,
	onRename,
	onCreate,
	onRemove,
	children,
}: ProjectGroupMenuProps) {
	const { t } = useLingui();
	return (
		<ContextMenu>
			<ContextMenuTrigger>{children}</ContextMenuTrigger>
			<ContextMenuContent className="w-52">
				<ContextMenuItem onPress={onRename}>
					<Text>{t({ message: "Rename" })}</Text>
				</ContextMenuItem>
				<ContextMenuItem disabled={!canCreate} onPress={onCreate}>
					<Text>{t({ message: "New section" })}</Text>
				</ContextMenuItem>
				<ContextMenuSeparator />
				<ContextMenuItem onPress={onRemove}>
					<Text>{t({ message: "Remove section" })}</Text>
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
}
