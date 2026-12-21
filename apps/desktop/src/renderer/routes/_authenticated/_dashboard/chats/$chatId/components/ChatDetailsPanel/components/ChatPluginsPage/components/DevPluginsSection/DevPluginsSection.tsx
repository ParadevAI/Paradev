import { Trans } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { Button } from "@superset/ui/button";
import { DevPluginIcons } from "renderer/routes/_authenticated/_dashboard/chats/components/DevPluginIcons";

interface DevPluginsSectionProps {
	agent: Dev;
	isGroup: boolean;
	onManage: () => void;
}

/** What a Dev may use as its owner, with the way to change it. */
export function DevPluginsSection({
	agent,
	isGroup,
	onManage,
}: DevPluginsSectionProps) {
	const used = [
		...(agent.paradevAccess ? ["paradev"] : []),
		...(agent.plugins ?? []),
	];
	return (
		<section className="flex flex-col gap-1">
			<h3 className="px-1 pb-1 font-medium text-muted-foreground text-xs">
				{isGroup ? (
					<Trans>{agent.name}'s plugins</Trans>
				) : (
					<Trans>Plugins</Trans>
				)}
			</h3>
			<p className="px-1 pb-1 text-muted-foreground text-xs">
				{used.length === 0 ? (
					<Trans>
						None yet. Give it GitHub, Linear, Gmail or others to work with your
						accounts.
					</Trans>
				) : (
					<Trans>What it can use as you.</Trans>
				)}
			</p>
			<div className="flex flex-wrap items-center gap-2 px-1">
				<DevPluginIcons plugins={used} />
				<Button
					size="xs"
					variant="outline"
					className="shrink-0"
					onClick={onManage}
				>
					{used.length === 0 ? (
						<Trans>Add plugins</Trans>
					) : (
						<Trans>Manage</Trans>
					)}
				</Button>
			</div>
		</section>
	);
}
