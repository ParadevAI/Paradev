import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { LuX } from "react-icons/lu";

interface FilterChipProps {
	label: ReactNode;
	onRemove?: () => void;
	description?: string;
}

export function FilterChip({ label, onRemove, description }: FilterChipProps) {
	const { t } = useLingui();
	const text = typeof label === "string" ? label : description;
	return (
		<span
			className={
				onRemove
					? "flex h-8 max-w-full items-stretch rounded-md border border-border text-sm"
					: "contents"
			}
		>
			<span
				className={
					onRemove
						? "flex min-w-0 max-w-[18rem] items-center px-2 text-foreground"
						: "contents"
				}
			>
				{typeof label === "string" ? (
					<span title={label} className="truncate">
						{label}
					</span>
				) : (
					label
				)}
			</span>
			{onRemove && (
				<button
					type="button"
					onClick={onRemove}
					aria-label={t({ message: "Remove filter" })}
					aria-description={text}
					className="flex shrink-0 items-center rounded-r-md px-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
				>
					<LuX className="size-3.5" />
				</button>
			)}
		</span>
	);
}
