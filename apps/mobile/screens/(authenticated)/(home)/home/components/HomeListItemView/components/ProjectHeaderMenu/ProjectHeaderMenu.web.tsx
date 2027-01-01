import { useLingui } from "@lingui/react/macro";
import {
	ContextMenu,
	ContextMenuCheckboxItem,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuLabel,
	ContextMenuSeparator,
	ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Text } from "@/components/ui/text";
import type { ProjectHeaderMenuProps } from "./ProjectHeaderMenu.types";

export function ProjectHeaderMenu({
	sections,
	current,
	canCreate,
	onMove,
	onCreate,
	children,
}: ProjectHeaderMenuProps) {
	const { t } = useLingui();
	const currentGroupName = sections.find(
		(section) => section.id === current,
	)?.name;
	return (
		<ContextMenu>
			<ContextMenuTrigger>{children}</ContextMenuTrigger>
			<ContextMenuContent className="w-52">
				<ContextMenuLabel>{t({ message: "Section" })}</ContextMenuLabel>
				{sections.map((section) => (
					<ContextMenuCheckboxItem
						key={section.id}
						checked={section.id === current}
						onCheckedChange={() => onMove(section.id)}
					>
						<Text>{section.name}</Text>
					</ContextMenuCheckboxItem>
				))}
				{currentGroupName ? (
					<ContextMenuItem onPress={() => onMove(null)}>
						<Text>{t({ message: `Remove from ${currentGroupName}` })}</Text>
					</ContextMenuItem>
				) : null}
				{sections.length > 0 ? <ContextMenuSeparator /> : null}
				<ContextMenuItem disabled={!canCreate} onPress={onCreate}>
					<Text>{t({ message: "New section…" })}</Text>
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
}
