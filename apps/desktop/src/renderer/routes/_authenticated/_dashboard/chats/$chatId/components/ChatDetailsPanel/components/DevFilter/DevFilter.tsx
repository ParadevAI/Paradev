import { Trans, useLingui } from "@lingui/react/macro";
import type { Dev, DevScope } from "@superset/chats-core";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { LuListFilter, LuX } from "react-icons/lu";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";

interface DevFilterProps {
	devs: Dev[];
	scope: DevScope;
	onChange: (scope: DevScope) => void;
}

/** Whose tasks, plugins and memory the side panel shows: every Dev's, or one Dev's with a way back to all. */
export function DevFilter({ devs, scope, onChange }: DevFilterProps) {
	const { t } = useLingui();
	const picked = devs.find((dev) => dev.id === scope);
	const pickedName = picked?.name;
	return (
		<div
			className={cn(
				"flex min-w-0 shrink-0 items-center rounded-md",
				picked && "bg-fill-selected pr-0.5",
			)}
		>
			<DropdownMenu>
				<DropdownMenuTrigger
					aria-label={
						picked
							? t({ message: `Showing ${pickedName}, filter by Dev` })
							: t({ message: "Filter by Dev" })
					}
					className="flex h-7 min-w-7 max-w-32 items-center justify-center gap-1.5 rounded-md px-1.5 text-muted-foreground text-xs hover:bg-fill-hover hover:text-foreground data-[state=open]:bg-fill-hover data-[state=open]:text-foreground"
				>
					{picked ? (
						<>
							<DevFace devId={picked.id} size={16} className="shrink-0" />
							<span className="truncate text-foreground">{picked.name}</span>
						</>
					) : (
						<LuListFilter className="size-4" />
					)}
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-52">
					<DropdownMenuCheckboxItem
						indicator="end"
						checked={scope === null}
						onCheckedChange={() => onChange(null)}
					>
						<Trans>All Devs</Trans>
					</DropdownMenuCheckboxItem>
					<DropdownMenuSeparator />
					{devs.map((dev) => (
						<DropdownMenuCheckboxItem
							key={dev.id}
							indicator="end"
							checked={scope === dev.id}
							onCheckedChange={() => onChange(dev.id)}
						>
							<DevFace devId={dev.id} size={18} className="shrink-0" />
							<span className="truncate">{dev.name}</span>
						</DropdownMenuCheckboxItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
			{picked && (
				<button
					type="button"
					aria-label={t({ message: "Show all Devs" })}
					onClick={() => onChange(null)}
					className="flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-fill-hover hover:text-foreground"
				>
					<LuX className="size-3" />
				</button>
			)}
		</div>
	);
}
