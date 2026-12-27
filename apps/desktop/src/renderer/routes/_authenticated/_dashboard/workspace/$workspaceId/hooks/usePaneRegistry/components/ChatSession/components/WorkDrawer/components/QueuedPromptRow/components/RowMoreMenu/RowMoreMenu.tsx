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
import { useRef, useState } from "react";
import {
	ROW_ACTION_CLASSNAME,
	ROW_ICON_ACTION_CLASSNAME,
} from "../../constants";

export function RowMoreMenu({
	tabbable,
	onEdit,
	onRemove,
	removeFolded,
}: {
	tabbable: boolean;
	onEdit: () => void;
	onRemove: () => void;
	removeFolded: () => boolean;
}) {
	const { t } = useLingui();
	const triggerRef = useRef<HTMLButtonElement>(null);
	const chosenRef = useRef<"edit" | "remove" | null>(null);
	const [showRemove, setShowRemove] = useState(false);
	return (
		<DropdownMenu
			onOpenChange={(open) => {
				if (open) setShowRemove(removeFolded());
			}}
		>
			<DropdownMenuTrigger asChild>
				<Button
					aria-label={t({ message: "More actions" })}
					className={cn(ROW_ACTION_CLASSNAME, ROW_ICON_ACTION_CLASSNAME)}
					onKeyDown={(event) => {
						if (event.key === "ArrowDown") event.preventDefault();
					}}
					ref={triggerRef}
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
					const chosen = chosenRef.current;
					chosenRef.current = null;
					if (!chosen) return;
					event.preventDefault();
					if (chosen === "remove") {
						// Focus must be in the row when it goes, so the drawer moves it to the next row.
						triggerRef.current?.focus();
						onRemove();
					}
				}}
			>
				<DropdownMenuItem
					onSelect={() => {
						chosenRef.current = "edit";
						onEdit();
					}}
				>
					<Trans>Edit</Trans>
				</DropdownMenuItem>
				{showRemove && (
					<DropdownMenuItem
						onSelect={() => {
							chosenRef.current = "remove";
						}}
					>
						<Trans>Remove</Trans>
					</DropdownMenuItem>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
