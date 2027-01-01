import { Switch } from "@superset/ui/switch";
import type { ReactNode } from "react";
import { PluginIcon } from "renderer/components/PluginIcon";

interface GroupPluginRowProps {
	id: string;
	icon: string;
	label: string;
	detail: ReactNode;
	isOn: boolean;
	isDisabled: boolean;
	onToggle: (isOn: boolean) => void;
}

/** One app of a group's Dev, with whose it is under its name. */
export function GroupPluginRow({
	id,
	icon,
	label,
	detail,
	isOn,
	isDisabled,
	onToggle,
}: GroupPluginRowProps) {
	return (
		<label
			htmlFor={id}
			className="flex items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-fill-hover has-disabled:hover:bg-transparent"
		>
			<PluginIcon pluginName={icon} className="size-5" />
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="truncate text-sm">{label}</span>
				{detail && (
					<span className="truncate text-muted-foreground text-xs">
						{detail}
					</span>
				)}
			</span>
			<Switch
				id={id}
				checked={isOn}
				disabled={isDisabled}
				onCheckedChange={onToggle}
			/>
		</label>
	);
}
