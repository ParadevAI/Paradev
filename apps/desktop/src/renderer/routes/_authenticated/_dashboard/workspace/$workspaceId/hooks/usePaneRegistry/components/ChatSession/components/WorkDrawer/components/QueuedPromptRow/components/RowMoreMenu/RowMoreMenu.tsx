import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { Ellipsis } from "lucide-react";
import { useRef } from "react";
import {
	ROW_ACTION_CLASSNAME,
	ROW_ICON_ACTION_CLASSNAME,
} from "../../constants";

export function RowMoreMenu({
	tabbable,
	onEdit,
}: {
	tabbable: boolean;
	onEdit: () => void;
}) {
	const { t } = useLingui();
	const editingRef = useRef(false);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					aria-label={t({ message: "More actions" })}
					className={cn(ROW_ACTION_CLASSNAME, ROW_ICON_ACTION_CLASSNAME)}
					onKeyDown={(event) => {
						if (event.key === "ArrowDown" || event.key === "ArrowUp")
							event.stopPropagation();
					}}
					size="icon"
					tabIndex={tabbable ? 0 : -1}
					type="button"
					variant="ghost"
				>
					<Ellipsis className="size-3.5" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				onCloseAutoFocus={(event) => {
					if (!editingRef.current) return;
					editingRef.current = false;
					event.preventDefault();
				}}
			>
				<DropdownMenuItem
					onSelect={() => {
						editingRef.current = true;
						onEdit();
					}}
				>
					<Trans>Edit</Trans>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
