import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { Checkbox } from "@superset/ui/checkbox";
import { Switch } from "@superset/ui/switch";
import { LuLoader } from "react-icons/lu";
import { PluginIcon } from "renderer/components/PluginIcon";

interface InstalledPlugin {
	name: string;
	displayName: string;
	accounts: string[];
}

export interface PluginAccess {
	paradevAccess: boolean;
	plugins: string[];
}

interface DevPluginPickerProps {
	devId: string;
	value: PluginAccess;
	/** Undefined until the owner's plugins have loaded. */
	installed: InstalledPlugin[] | undefined;
	hasLoadError: boolean;
	isDisabled: boolean;
	onRetryLoad: () => void;
	onChange: (next: PluginAccess) => void;
}

/** Paradev itself and the owner's installed plugins, each with a switch, and one box to turn them all on or off. */
export function DevPluginPicker({
	devId,
	value,
	installed,
	hasLoadError,
	isDisabled,
	onRetryLoad,
	onChange,
}: DevPluginPickerProps) {
	const { t } = useLingui();
	const { paradevAccess, plugins } = value;
	const installedNames = installed?.map((plugin) => plugin.name) ?? [];
	const isAllOn =
		paradevAccess && installedNames.every((name) => plugins.includes(name));
	const isSomeOn =
		paradevAccess || installedNames.some((name) => plugins.includes(name));
	const setAll = (isOn: boolean) => {
		const notListed = plugins.filter((name) => !installedNames.includes(name));
		onChange({
			paradevAccess: isOn,
			plugins: isOn ? [...notListed, ...installedNames] : notListed,
		});
	};
	const row = (
		key: string,
		icon: string,
		label: string,
		detail: string | null,
		isOn: boolean,
		onToggle: (isOn: boolean) => void,
	) => (
		<label
			key={key}
			htmlFor={`dev-plugin-${devId}-${key}`}
			className="flex items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-fill-hover"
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
				id={`dev-plugin-${devId}-${key}`}
				checked={isOn}
				disabled={isDisabled}
				onCheckedChange={onToggle}
			/>
		</label>
	);
	return (
		<div className="flex flex-col">
			<label
				htmlFor={`dev-plugins-${devId}-all`}
				className="flex items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-fill-hover has-disabled:hover:bg-transparent"
			>
				<span className="min-w-0 flex-1 truncate font-medium text-sm">
					<Trans>Select all</Trans>
				</span>
				<span className="flex w-8 justify-center">
					<Checkbox
						id={`dev-plugins-${devId}-all`}
						checked={isAllOn || (isSomeOn && "indeterminate")}
						disabled={!installed || isDisabled}
						onCheckedChange={(checked) => setAll(checked === true)}
					/>
				</span>
			</label>
			<div className="mt-1 flex flex-col border-t pt-1">
				{row(
					"paradev",
					"superset",
					"Paradev",
					t({ message: "Start workspaces and coding agents" }),
					paradevAccess,
					(isOn) => onChange({ paradevAccess: isOn, plugins }),
				)}
				{installed?.map((plugin) =>
					row(
						plugin.name,
						plugin.name,
						plugin.displayName,
						plugin.accounts[0] ?? null,
						plugins.includes(plugin.name),
						(isOn) =>
							onChange({
								paradevAccess,
								plugins: isOn
									? [...plugins, plugin.name]
									: plugins.filter((name) => name !== plugin.name),
							}),
					),
				)}
				{!installed && (
					<div className="flex items-center gap-2 px-1 py-3 text-muted-foreground text-sm">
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
								<SpinningIcon icon={LuLoader} className="size-4 animate-spin" />
								<Trans>Loading…</Trans>
							</>
						)}
					</div>
				)}
			</div>
		</div>
	);
}
