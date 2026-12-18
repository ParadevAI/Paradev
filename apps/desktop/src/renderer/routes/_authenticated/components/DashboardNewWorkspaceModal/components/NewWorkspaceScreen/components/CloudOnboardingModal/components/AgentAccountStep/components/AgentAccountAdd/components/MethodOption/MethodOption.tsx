import { RadioGroupItem } from "@superset/ui/radio-group";
import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";

interface MethodOptionProps {
	value: string;
	selected: boolean;
	title: ReactNode;
	titleId: string;
	detail: ReactNode;
	/** Shown under the option while it is selected, e.g. a key field. */
	children?: ReactNode;
}

export function MethodOption({
	value,
	selected,
	title,
	titleId,
	detail,
	children,
}: MethodOptionProps) {
	const id = `cloud-account-method-${value}`;
	return (
		<div className={cn("px-3 py-2.5", selected && "bg-accent/30")}>
			<label className="flex cursor-pointer items-start gap-3" htmlFor={id}>
				<RadioGroupItem className="mt-0.5" id={id} value={value} />
				<span className="min-w-0 flex-1">
					<span className="block text-sm font-medium" id={titleId}>
						{title}
					</span>
					<span className="mt-0.5 block text-xs text-muted-foreground">
						{detail}
					</span>
				</span>
			</label>
			{selected && children && <div className="mt-2.5 pl-7">{children}</div>}
		</div>
	);
}
