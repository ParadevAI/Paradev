import { Plural, Trans } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { getPluginByName } from "@superset/shared/plugins";
import type { AppRouter } from "@superset/trpc";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import type { inferRouterOutputs } from "@trpc/server";
import { useState } from "react";
import { LuLoader } from "react-icons/lu";
import { DevHeading } from "../../../DevHeading";
import { GroupPluginRow } from "./components/GroupPluginRow";
import {
	ShareAccessDialog,
	type SharedApp,
} from "./components/ShareAccessDialog";

export type GroupDevPlugin =
	inferRouterOutputs<AppRouter>["chats"]["groupDevPlugins"]["list"][number];

interface GroupPluginsSectionProps {
	dev: Dev;
	/** Headed by the Dev, when the chat has two or more Devs. */
	named: boolean;
	meId: string;
	isGroupOwner: boolean;
	/** What members turned on for this Dev; undefined until it has loaded. */
	inUse: GroupDevPlugin[] | undefined;
	/** The viewer's own connected plugins; undefined until they have loaded. */
	own: SharedApp[] | undefined;
	hasLoadError: boolean;
	onRetryLoad: () => void;
	onGetMorePlugins: () => void;
	/** Both settle once `inUse` shows the change, or it was refused. */
	onTurnOn: (app: string) => Promise<unknown>;
	onTurnOff: (app: string) => Promise<unknown>;
}

const PARADEV: SharedApp = { name: "paradev", displayName: "Paradev" };

/**
 * What a group's Dev may use. Each member turns on their own plugins for it, for everyone in the group; a plugin in use
 * says whose it is, and only that member and the group's owner turn it off.
 */
export function GroupPluginsSection({
	dev,
	named,
	meId,
	isGroupOwner,
	inUse,
	own,
	hasLoadError,
	onRetryLoad,
	onGetMorePlugins,
	onTurnOn,
	onTurnOff,
}: GroupPluginsSectionProps) {
	const [asking, setAsking] = useState<SharedApp | null>(null);
	const [changing, setChanging] = useState<{
		app: string;
		isOn: boolean;
	} | null>(null);
	const { name } = dev;
	const change = async (app: string, isOn: boolean) => {
		setChanging({ app, isOn });
		await (isOn ? onTurnOn(app) : onTurnOff(app));
		setChanging(null);
	};
	const mine = [PARADEV, ...(own ?? [])];
	const apps: SharedApp[] = [
		...mine,
		...(inUse ?? [])
			.filter(({ app }) => !mine.some((plugin) => plugin.name === app))
			.map(({ app }) => ({
				name: app,
				displayName: getPluginByName(app)?.interface.displayName ?? app,
			})),
	];
	const detailOf = (app: string, lent: GroupDevPlugin | undefined) => {
		const isExpired = lent?.state === "expired";
		if (lent?.userId === meId) {
			return isExpired ? (
				<Trans>Yours, connect it again in Plugins</Trans>
			) : (
				<Trans>Yours, for everyone here</Trans>
			);
		}
		if (lent) {
			const person = lent.userName;
			return isExpired ? (
				<Trans>{person}'s, they need to connect it again</Trans>
			) : (
				<Trans>{person}'s, for everyone here</Trans>
			);
		}
		if (app === PARADEV.name)
			return <Trans>Start workspaces and coding agents</Trans>;
		const [first, ...others] =
			own?.find((plugin) => plugin.name === app)?.accounts ?? [];
		return others.length === 0 ? (
			first?.label
		) : (
			<Plural value={others.length + 1} one="# account" other="# accounts" />
		);
	};
	return (
		<section aria-label={name} className="flex flex-col gap-2">
			{named && <DevHeading dev={dev} />}
			<p className="px-1 text-muted-foreground text-xs">
				<Trans>
					{name} belongs to the group. Turn on a plugin of yours, and everyone
					here can have {name} act as you there.
				</Trans>
			</p>
			{inUse ? (
				<div className="flex flex-col">
					{apps.map((app) => {
						const lent = inUse.find((plugin) => plugin.app === app.name);
						const canTurnOff = lent?.userId === meId || isGroupOwner;
						return (
							<GroupPluginRow
								key={app.name}
								id={`group-plugin-${dev.id}-${app.name}`}
								icon={app.name === PARADEV.name ? "superset" : app.name}
								label={app.displayName}
								detail={detailOf(app.name, lent)}
								isOn={
									changing?.app === app.name
										? changing.isOn
										: lent !== undefined
								}
								isDisabled={
									changing !== null || (lent !== undefined && !canTurnOff)
								}
								onToggle={(isOn) =>
									isOn ? setAsking(app) : void change(app.name, false)
								}
							/>
						);
					})}
				</div>
			) : null}
			{(!inUse || !own) && (
				<div className="flex items-center gap-2 px-1 py-3 text-muted-foreground text-sm">
					{hasLoadError ? (
						<>
							<Trans>Couldn't load the plugins.</Trans>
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
			<Button
				type="button"
				variant="ghost"
				size="sm"
				className="self-start px-1 text-muted-foreground"
				onClick={onGetMorePlugins}
			>
				<Trans>Get more plugins</Trans>
			</Button>
			<ShareAccessDialog
				app={asking}
				devName={name}
				onCancel={() => setAsking(null)}
				onConfirm={(app) => {
					setAsking(null);
					void change(app.name, true);
				}}
			/>
		</section>
	);
}
