import { getPluginByName } from "@superset/shared/plugins";
import { PluginIcon } from "renderer/components/PluginIcon";

/** The plugins a Dev uses, by icon and name, with nothing to change. */
export function DevPluginList({ plugins }: { plugins: string[] }) {
	return (
		<ul className="m-0 flex list-none flex-col p-0">
			{plugins.map((plugin) => (
				<li key={plugin} className="flex items-center gap-2.5 px-1 py-1.5">
					<PluginIcon pluginName={plugin} className="size-5" />
					<span className="truncate text-sm">
						{getPluginByName(plugin)?.interface.displayName ?? plugin}
					</span>
				</li>
			))}
		</ul>
	);
}
