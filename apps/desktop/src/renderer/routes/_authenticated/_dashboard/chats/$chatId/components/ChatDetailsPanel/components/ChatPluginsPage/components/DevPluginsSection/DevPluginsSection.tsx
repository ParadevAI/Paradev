import { Trans } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import { DevHeading } from "../../../DevHeading";
import { DevPluginList } from "./components/DevPluginList";
import {
	DevPluginPicker,
	type PluginAccess,
} from "./components/DevPluginPicker";

interface DevPluginsSectionProps {
	dev: Dev;
	/** Headed by the Dev, when the chat has two or more Devs. */
	named: boolean;
	installed:
		| { name: string; displayName: string; accounts: string[] }[]
		| undefined;
	hasLoadError: boolean;
	onRetryLoad: () => void;
	onGetMorePlugins: () => void;
	/** Resolves to whether it saved. */
	onSave: (patch: PluginAccess) => Promise<boolean>;
}

/** What a Dev may use as its owner, switched on and off in place. Others see what it uses, read-only. */
export function DevPluginsSection({
	dev,
	named,
	installed,
	hasLoadError,
	onRetryLoad,
	onGetMorePlugins,
	onSave,
}: DevPluginsSectionProps) {
	const [access, setAccess] = useState<PluginAccess>({
		paradevAccess: dev.paradevAccess ?? false,
		plugins: dev.plugins ?? [],
	});
	const [isSaving, setSaving] = useState(false);
	const name = dev.name;
	const change = async (next: PluginAccess) => {
		const before = access;
		setAccess(next);
		setSaving(true);
		const isSaved = await onSave(next);
		setSaving(false);
		if (!isSaved) setAccess(before);
	};
	return (
		<section aria-label={name} className="flex flex-col gap-2">
			{named && <DevHeading dev={dev} />}
			{dev.plugins === undefined ? (
				<>
					{dev.ownerId !== null && !!dev.pluginNames?.length && (
						<DevPluginList plugins={dev.pluginNames} />
					)}
					<p className="px-1 text-muted-foreground text-xs">
						{dev.ownerId === null ? (
							<Trans>
								{name} belongs to the group and uses no one's plugins.
							</Trans>
						) : dev.pluginNames === undefined ? (
							<Trans>
								Only {name}'s owner can see and change what it uses.
							</Trans>
						) : dev.pluginNames.length === 0 ? (
							<Trans>{name} uses no plugins yet.</Trans>
						) : (
							<Trans>Only {name}'s owner can change these.</Trans>
						)}
					</p>
				</>
			) : (
				<>
					<p className="px-1 text-muted-foreground text-xs">
						<Trans>
							What it can use as you. It uses your accounts, also when someone
							else asks it in a group.
						</Trans>
					</p>
					<DevPluginPicker
						devId={dev.id}
						value={access}
						installed={installed}
						hasLoadError={hasLoadError}
						isDisabled={isSaving}
						onRetryLoad={onRetryLoad}
						onChange={(next) => void change(next)}
					/>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						className="self-start px-1 text-muted-foreground"
						onClick={onGetMorePlugins}
					>
						<Trans>Get more plugins</Trans>
					</Button>
				</>
			)}
		</section>
	);
}
