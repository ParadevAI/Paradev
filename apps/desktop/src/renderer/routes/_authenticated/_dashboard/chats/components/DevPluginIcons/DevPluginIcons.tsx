import { useFormat } from "@superset/i18n/react";
import { getPluginByName } from "@superset/shared/plugins";
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@superset/ui/hover-card";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { PluginIcon } from "renderer/components/PluginIcon";

/** The app a Dev uses to act in Paradev itself, as plugins name it. */
const PARADEV_PLUGIN = "superset";

const MAX_VISIBLE_PLUGINS = 5;
const MIN_HIDDEN_PLUGINS = 2;

function catalogName(plugin: string) {
	return plugin === "paradev" ? PARADEV_PLUGIN : plugin;
}

function pluginLabel(plugin: string) {
	return getPluginByName(catalogName(plugin))?.interface.displayName ?? plugin;
}

interface DevPluginIconsProps {
	/** Plugin names; `paradev` is Paradev itself. */
	plugins: string[];
	className?: string;
}

/** The plugins a Dev or a listing uses, as a row of their icons. */
export function DevPluginIcons({ plugins, className }: DevPluginIconsProps) {
	const { formatNumber, formatList } = useFormat();
	const [isCardOpen, setCardOpen] = useState(false);
	if (plugins.length === 0) return null;
	const hiddenCount = plugins.length - MAX_VISIBLE_PLUGINS;
	if (hiddenCount < MIN_HIDDEN_PLUGINS) {
		return (
			<span className={cn("flex shrink-0 items-center gap-1", className)}>
				{plugins.map((plugin) => (
					<span key={plugin} title={plugin} className="flex">
						<PluginIcon pluginName={catalogName(plugin)} className="size-4" />
					</span>
				))}
			</span>
		);
	}
	return (
		<HoverCard
			open={isCardOpen}
			onOpenChange={setCardOpen}
			openDelay={150}
			closeDelay={120}
		>
			<HoverCardTrigger asChild>
				<span
					className={cn("flex shrink-0 items-center gap-1", className)}
					onPointerDown={() => setCardOpen(false)}
				>
					<span className="sr-only">
						{formatList(plugins.map(pluginLabel))}
					</span>
					{plugins.slice(0, MAX_VISIBLE_PLUGINS).map((plugin) => (
						<PluginIcon
							key={plugin}
							pluginName={catalogName(plugin)}
							className="size-4"
						/>
					))}
					<span
						aria-hidden
						className="flex h-4 items-center rounded-full bg-muted px-1.5 font-medium text-[10px] text-muted-foreground tabular-nums leading-none"
					>
						+{formatNumber(hiddenCount)}
					</span>
				</span>
			</HoverCardTrigger>
			<HoverCardContent
				align="end"
				className="w-52 p-1.5"
				onClick={(event) => event.stopPropagation()}
				onPointerDown={(event) => event.stopPropagation()}
			>
				<ul className="flex max-h-96 flex-col overflow-y-auto">
					{plugins.map((plugin) => (
						<li
							key={plugin}
							className="flex items-center gap-2 rounded-md px-1.5 py-1 text-foreground text-sm"
						>
							<PluginIcon pluginName={catalogName(plugin)} className="size-5" />
							<span className="truncate">{pluginLabel(plugin)}</span>
						</li>
					))}
				</ul>
			</HoverCardContent>
		</HoverCard>
	);
}
