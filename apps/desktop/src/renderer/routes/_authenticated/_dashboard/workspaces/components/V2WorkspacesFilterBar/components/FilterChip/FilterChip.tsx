import { useLingui } from "@lingui/react/macro";
import { LuX } from "react-icons/lu";

interface FilterChipProps {
	label: string;
	onRemove: () => void;
}

export function FilterChip({ label, onRemove }: FilterChipProps) {
	const { t } = useLingui();
	return (
		<span className="flex h-8 max-w-full items-stretch rounded-md border border-border text-sm">
			<span className="flex min-w-0 max-w-[18rem] items-center px-2 text-foreground">
				<span title={label} className="truncate">
					{label}
				</span>
			</span>
			<button
				type="button"
				onClick={onRemove}
				aria-label={t({ message: "Remove filter" })}
				aria-description={label}
				className="flex shrink-0 items-center rounded-r-md px-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
			>
				<LuX className="size-3.5" />
			</button>
		</span>
	);
}
