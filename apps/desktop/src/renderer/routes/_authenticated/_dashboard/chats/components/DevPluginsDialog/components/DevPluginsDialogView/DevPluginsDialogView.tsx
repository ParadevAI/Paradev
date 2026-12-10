import { Trans, useLingui } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Switch } from "@superset/ui/switch";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { LuLoader } from "react-icons/lu";
import { PluginIcon } from "renderer/components/PluginIcon";

interface InstalledPlugin {
	name: string;
	displayName: string;
	accounts: string[];
}

interface DevPluginsDialogViewProps {
	dev: Dev;
	/** Undefined until the owner's plugins have loaded. */
	installed: InstalledPlugin[] | undefined;
	hasLoadError: boolean;
	onRetryLoad: () => void;
	onGetMorePlugins: () => void;
	onOpenChange: (open: boolean) => void;
	/** Resolves to whether it saved. */
	onSave: (patch: {
		paradevAccess: boolean;
		plugins: string[];
	}) => Promise<boolean>;
}

export function DevPluginsDialogView({
	dev,
	installed,
	hasLoadError,
	onRetryLoad,
	onGetMorePlugins,
	onOpenChange,
	onSave,
}: DevPluginsDialogViewProps) {
	const { t } = useLingui();
	const [paradevAccess, setParadevAccess] = useState(
		dev.paradevAccess ?? false,
	);
	const [plugins, setPlugins] = useState(dev.plugins ?? []);
	const [isBusy, setBusy] = useState(false);
	const installedNames = installed?.map((plugin) => plugin.name) ?? [];
	const isAllOn =
		paradevAccess && installedNames.every((name) => plugins.includes(name));
	const isSomeOn =
		paradevAccess || installedNames.some((name) => plugins.includes(name));
	const setAll = (isOn: boolean) => {
		setParadevAccess(isOn);
		setPlugins((current) => {
			const notListed = current.filter(
				(name) => !installedNames.includes(name),
			);
			return isOn ? [...notListed, ...installedNames] : notListed;
		});
	};
	const save = async () => {
		if (isBusy) return;
		setBusy(true);
		const isSaved = await onSave({ paradevAccess, plugins });
		setBusy(false);
		if (isSaved) onOpenChange(false);
	};
	const row = (
		key: string,
		icon: string,
		label: string,
		detail: string | null,
		isOn: boolean,
		onChange: (isOn: boolean) => void,
	) => (
		<label
			key={key}
			htmlFor={`dev-plugin-${key}`}
			className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-fill-hover"
		>
			<PluginIcon pluginName={icon} className="size-6" />
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="truncate font-medium text-sm">{label}</span>
				{detail && (
					<span className="truncate text-muted-foreground text-xs">
						{detail}
					</span>
				)}
			</span>
			<Switch
				id={`dev-plugin-${key}`}
				checked={isOn}
				onCheckedChange={onChange}
			/>
		</label>
	);
	return (
		<Dialog open onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>
						<Trans>Plugins for {dev.name}</Trans>
					</DialogTitle>
					<DialogDescription>
						<Trans>
							What it can use as you. It uses your accounts, also when someone
							else asks it in a group.
						</Trans>
					</DialogDescription>
				</DialogHeader>
				<div className="-mx-2 flex flex-col">
					<label
						htmlFor="dev-plugins-select-all"
						className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-fill-hover has-disabled:hover:bg-transparent"
					>
						<span className="min-w-0 flex-1 truncate font-medium text-sm">
							<Trans>Select all</Trans>
						</span>
						<Switch
							id="dev-plugins-select-all"
							checked={isAllOn}
							disabled={!installed}
							onCheckedChange={setAll}
							className={cn(
								isSomeOn &&
									!isAllOn &&
									"bg-primary/50! [&>[data-slot=switch-thumb]]:translate-x-[7px]!",
							)}
						/>
					</label>
					<div className="mt-1 flex max-h-[50vh] flex-col overflow-y-auto border-t pt-1">
						{row(
							"paradev",
							"superset",
							"Paradev",
							t({ message: "Start workspaces and coding agents" }),
							paradevAccess,
							setParadevAccess,
						)}
						{installed?.map((plugin) =>
							row(
								plugin.name,
								plugin.name,
								plugin.displayName,
								plugin.accounts[0] ?? null,
								plugins.includes(plugin.name),
								(isOn) =>
									setPlugins((current) =>
										isOn
											? [...current, plugin.name]
											: current.filter((name) => name !== plugin.name),
									),
							),
						)}
						{!installed && (
							<div className="flex items-center gap-2 px-2 py-3 text-muted-foreground text-sm">
								{hasLoadError ? (
									<>
										<Trans>Couldn't load your plugins.</Trans>
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={onRetryLoad}
										>
											<Trans>Try again</Trans>
										</Button>
									</>
								) : (
									<>
										<SpinningIcon
											icon={LuLoader}
											className="size-4 animate-spin"
										/>
										<Trans>Loading…</Trans>
									</>
								)}
							</div>
						)}
					</div>
				</div>
				<div className="flex items-center justify-between gap-3">
					<Button
						type="button"
						variant="ghost"
						className="text-muted-foreground"
						onClick={onGetMorePlugins}
					>
						<Trans>Get more plugins</Trans>
					</Button>
					<Button disabled={isBusy} onClick={() => void save()}>
						<Trans>Save</Trans>
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
