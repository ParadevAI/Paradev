import type { SessionConfigOption } from "@superset/chat/protocol";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";

export function TraitToggle({
	option,
	value = "on",
	icon,
	label,
	onSelect,
}: {
	option: SessionConfigOption;
	/** The value of `option` this toggle turns on; `off` turns it off. */
	value?: string;
	icon: (on: boolean) => ReactNode;
	label: string;
	onSelect: (configId: string, value: string) => void;
}) {
	const on = option.currentValue === value;
	return (
		<button
			aria-pressed={on}
			className={cn(
				"flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11px] font-medium transition-colors hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
				on ? "text-highlight" : "text-muted-foreground/70",
			)}
			onClick={() => onSelect(option.id, on ? "off" : value)}
			title={option.label}
			type="button"
		>
			{icon(on)}
			<span>{label}</span>
		</button>
	);
}
