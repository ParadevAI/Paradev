import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Ellipsis } from "lucide-react";
import type { ReactNode } from "react";

/** The quiet button beside an action card's main one. */
export function ActionCardMenu({ children }: { children: ReactNode }) {
	const { t } = useLingui();
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					aria-label={t({ message: "More actions" })}
					className="text-muted-foreground"
					size="icon-sm"
					variant="ghost"
				>
					<Ellipsis />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">{children}</DropdownMenuContent>
		</DropdownMenu>
	);
}
