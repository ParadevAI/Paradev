import { COMPANY } from "@superset/shared/constants";
import { PluginIcon } from "@/app/[lang]/components/PluginIcon";
import pluginDocs from "../../../../../../../../docs/content/docs/plugins/available/meta.json";

const DOCUMENTED_PLUGINS = new Set(pluginDocs.pages);

interface PluginRowProps {
	name: string;
	displayName: string;
	description: string;
	version: string;
}

export function PluginRow({
	name,
	displayName,
	description,
	version,
}: PluginRowProps) {
	return (
		<li className="flex min-w-0 items-center gap-3 px-4 py-3">
			<PluginIcon name={name} />
			<div className="min-w-0 flex-1">
				<p className="font-medium text-foreground text-sm">
					{DOCUMENTED_PLUGINS.has(name) ? (
						<a
							href={`${COMPANY.DOCS_URL}/plugins/available/${name}`}
							className="underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current"
						>
							{displayName}
						</a>
					) : (
						displayName
					)}
				</p>
				<p className="text-muted-foreground text-sm">{description}</p>
			</div>
			<span className="shrink-0 font-mono text-muted-foreground text-xs">
				v{version}
			</span>
		</li>
	);
}
