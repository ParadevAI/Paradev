import type { ReactNode } from "react";
import { PluginIcon } from "renderer/components/PluginIcon";
import { ActionCard } from "../../../../../ActionCard";

export function PluginActionCard({
	plugin,
	displayName,
	description,
	actions,
	children,
}: {
	plugin: string;
	displayName: string;
	description: ReactNode;
	actions?: ReactNode;
	children?: ReactNode;
}) {
	return (
		<ActionCard
			aria-label={displayName}
			icon={
				<PluginIcon
					className="size-11 rounded-none bg-transparent"
					pluginName={plugin}
				/>
			}
			title={displayName}
			description={description}
			actions={actions}
		>
			{children}
		</ActionCard>
	);
}
