import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Spinner } from "@superset/ui/spinner";
import {
	LuArrowUp,
	LuCheck,
	LuCircleOff,
	LuEllipsis,
	LuTrash2,
} from "react-icons/lu";
import { PluginIcon } from "renderer/components/PluginIcon";
import type { CatalogPlugin } from "renderer/hooks/usePluginCatalog";
import { ManagedBadge } from "renderer/routes/_authenticated/_dashboard/plugins/components/ManagedBadge";
import { PluginKindBadges } from "renderer/routes/_authenticated/_dashboard/plugins/components/PluginKindBadges";

interface PluginCardProps {
	plugin: CatalogPlugin;
	isInstalled: boolean;
	isConnected: boolean;
	isBusy: boolean;
	isPending?: boolean;
	onOpen: (plugin: CatalogPlugin) => void;
	onInstall: (plugin: CatalogPlugin) => void;
	onUninstall: (plugin: CatalogPlugin) => void;
	onDisable: (plugin: CatalogPlugin) => void;
	onUpdate: (plugin: CatalogPlugin) => void;
}

export function PluginCard({
	plugin,
	isInstalled,
	isConnected,
	isBusy,
	isPending = false,
	onOpen,
	onInstall,
	onUninstall,
	onDisable,
	onUpdate,
}: PluginCardProps) {
	const { t } = useLingui();
	const disabled = isBusy || isPending;
	return (
		// biome-ignore lint/a11y/useSemanticElements: the card nests a real button (the ··· menu); a native <button> cannot contain it
		<div
			role="button"
			tabIndex={0}
			onClick={() => onOpen(plugin)}
			onKeyDown={(event) => {
				// Only when the card itself is focused — Enter on a nested
				// button (Install, ···) must not also navigate.
				if (event.target !== event.currentTarget) return;
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					onOpen(plugin);
				}
			}}
			className="flex cursor-pointer items-center gap-3 rounded-lg p-3 text-left transition-colors hover:bg-fill-hover"
		>
			<PluginIcon
				pluginName={plugin.name}
				icon={plugin.interface.icon}
				iconUrl={plugin.iconUrl}
			/>
			<div className="min-w-0 flex-1">
				<div className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
					{/* Truncates so the badges and status keep their width; without
					    it every sibling is shrink-0 and the row overruns the card,
					    painting over the ··· menu. */}
					<span className="truncate">{plugin.interface.displayName}</span>
					<PluginKindBadges plugin={plugin} />
					{plugin.managed && <ManagedBadge compact />}
					{isInstalled && !isConnected ? (
						<span className="shrink-0 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
							<Trans>Not connected</Trans>
						</span>
					) : isConnected ? (
						<LuCheck className="size-3.5 shrink-0 text-muted-foreground" />
					) : null}
					{plugin.updateAvailable && isInstalled && (
						<Button
							variant="outline"
							size="xs"
							disabled={disabled}
							className="h-4 shrink-0 gap-0.5 rounded px-1 text-[9px] font-medium tracking-wide uppercase"
							onClick={(event) => {
								event.stopPropagation();
								onUpdate(plugin);
							}}
						>
							<LuArrowUp className="size-2.5" />
							<Trans>Update</Trans>
						</Button>
					)}
				</div>
				<p className="truncate text-xs text-muted-foreground">
					{plugin.description}
				</p>
			</div>
			{isInstalled ? (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button
							variant="ghost"
							size="icon-xs"
							className="shrink-0 text-muted-foreground"
							aria-label={t({
								message: `${plugin.interface.displayName} options`,
							})}
							aria-busy={isPending}
							onClick={(event) => event.stopPropagation()}
						>
							{isPending ? (
								<Spinner
									aria-hidden
									className="size-3.5 motion-reduce:animate-none"
								/>
							) : (
								<LuEllipsis className="size-4" />
							)}
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent
						align="end"
						onClick={(event) => event.stopPropagation()}
					>
						{plugin.updateAvailable && (
							<DropdownMenuItem
								disabled={disabled}
								onSelect={() => onUpdate(plugin)}
							>
								<LuArrowUp className="size-4" />
								<Trans>Update</Trans>
							</DropdownMenuItem>
						)}
						{plugin.managed ? (
							<DropdownMenuItem
								disabled={disabled}
								onSelect={() => onDisable(plugin)}
							>
								<LuCircleOff className="size-4" />
								<Trans>Disable</Trans>
							</DropdownMenuItem>
						) : (
							<DropdownMenuItem
								variant="destructive"
								disabled={disabled}
								onSelect={() => onUninstall(plugin)}
							>
								<LuTrash2 className="size-4" />
								<Trans>Remove</Trans>
							</DropdownMenuItem>
						)}
					</DropdownMenuContent>
				</DropdownMenu>
			) : (
				<Button
					variant="outline"
					size="sm"
					className="shrink-0"
					disabled={disabled}
					onClick={(event) => {
						event.stopPropagation();
						onInstall(plugin);
					}}
				>
					{isPending ? (
						<>
							<Spinner
								aria-hidden
								className="size-3.5 motion-reduce:animate-none"
							/>
							<Trans>Installing...</Trans>
						</>
					) : (
						<Trans>Install</Trans>
					)}
				</Button>
			)}
		</div>
	);
}
