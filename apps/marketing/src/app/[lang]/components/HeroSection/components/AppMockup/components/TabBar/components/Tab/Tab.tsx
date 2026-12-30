import type { ReactNode } from "react";
import { LuX } from "react-icons/lu";
import { ShimmerText } from "@/app/[lang]/components/ShimmerText";

interface TabProps {
	icon: ReactNode;
	label: ReactNode;
	active?: boolean;
	working?: boolean;
}

export function Tab({ icon, label, active, working }: TabProps) {
	return (
		<div
			className={`flex h-7 shrink-0 items-center gap-1.5 rounded-md pl-2 ${active ? "bg-white shadow-xs ring-1 ring-foreground/5 pr-1" : "pr-2"}`}
		>
			{icon}
			{working ? (
				<ShimmerText className="whitespace-nowrap">{label}</ShimmerText>
			) : (
				<span
					className={`whitespace-nowrap ${active ? "text-foreground" : "text-foreground/80"}`}
				>
					{label}
				</span>
			)}
			{active && (
				<span className="flex size-5 items-center justify-center rounded-[5px] text-muted-foreground">
					<LuX className="size-3.5" />
				</span>
			)}
		</div>
	);
}
