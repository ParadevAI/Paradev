import { Trans, useLingui } from "@lingui/react/macro";
import { Label } from "@superset/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { Switch } from "@superset/ui/switch";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { HighlightText } from "renderer/routes/_authenticated/settings/components/HighlightText";
import { SettingsSection } from "renderer/routes/_authenticated/settings/components/SettingsSection";
import {
	type ChangesOpenTarget,
	type ComposerEnterBehavior,
	useSettings,
} from "renderer/stores/settings";
import { useSettingsSearchQuery } from "renderer/stores/settings-state";
import {
	isItemVisible,
	SETTING_ITEM_ID,
	type SettingItemId,
} from "../../../utils/settings-search";
import { AcpChatSetting } from "./components/AcpChatSetting";
import { AgentSessionPlacementSetting } from "./components/AgentSessionPlacementSetting";
import { GithubStarRow } from "./components/GithubStarRow";
import { TelemetrySetting } from "./components/TelemetrySetting";

interface BehaviorSettingsProps {
	visibleItems?: SettingItemId[] | null;
}

export function BehaviorSettings({ visibleItems }: BehaviorSettingsProps) {
	const { t } = useLingui();
	const searchQuery = useSettingsSearchQuery();
	const showConfirmQuit = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_CONFIRM_QUIT,
		visibleItems,
	);
	const showChangesOpenTarget = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_CHANGES_OPEN_TARGET,
		visibleItems,
	);
	const showResourceMonitor = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_RESOURCE_MONITOR,
		visibleItems,
	);
	const showDictation = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_DICTATION,
		visibleItems,
	);
	const showComposerEnter = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_COMPOSER_ENTER,
		visibleItems,
	);
	const showParadevAnywhere = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_PARADEV_ANYWHERE,
		visibleItems,
	);
	const showAgentSessionPlacement = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_AGENT_SESSION_PLACEMENT,
		visibleItems,
	);
	const showAcpChat = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_ACP_CHAT,
		visibleItems,
	);
	const showTelemetry = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_TELEMETRY,
		visibleItems,
	);
	const showAppSection =
		showConfirmQuit || showResourceMonitor || showParadevAnywhere;
	const showAgentsSection =
		showAgentSessionPlacement ||
		showAcpChat ||
		showChangesOpenTarget ||
		showDictation ||
		showComposerEnter;
	const showStarGithub = isItemVisible(
		SETTING_ITEM_ID.BEHAVIOR_STAR_GITHUB,
		visibleItems,
	);

	const utils = electronTrpc.useUtils();
	const changesOpenTarget = useSettings((s) => s.changesOpenTarget);
	const dictationEnabled = useSettings((s) => s.dictationEnabled);
	const composerEnterBehavior = useSettings((s) => s.composerEnterBehavior);
	const paradevAnywhereShown = useSettings((s) => s.showParadevAnywhereButton);
	const updateSetting = useSettings((s) => s.update);

	const { data: confirmOnQuit, isLoading: isConfirmLoading } =
		electronTrpc.settings.getConfirmOnQuit.useQuery();
	const setConfirmOnQuit = electronTrpc.settings.setConfirmOnQuit.useMutation({
		onMutate: async ({ enabled }) => {
			await utils.settings.getConfirmOnQuit.cancel();
			const previous = utils.settings.getConfirmOnQuit.getData();
			utils.settings.getConfirmOnQuit.setData(undefined, enabled);
			return { previous };
		},
		onError: (_err, _vars, context) => {
			if (context?.previous !== undefined) {
				utils.settings.getConfirmOnQuit.setData(undefined, context.previous);
			}
		},
		onSettled: () => {
			utils.settings.getConfirmOnQuit.invalidate();
		},
	});

	const handleConfirmToggle = (enabled: boolean) => {
		setConfirmOnQuit.mutate({ enabled });
	};

	const { data: resourceMonitorEnabled, isLoading: isResourceMonitorLoading } =
		electronTrpc.settings.getShowResourceMonitor.useQuery();
	const setShowResourceMonitor =
		electronTrpc.settings.setShowResourceMonitor.useMutation({
			onMutate: async ({ enabled }) => {
				await utils.settings.getShowResourceMonitor.cancel();
				const previous = utils.settings.getShowResourceMonitor.getData();
				utils.settings.getShowResourceMonitor.setData(undefined, enabled);
				return { previous };
			},
			onError: (_err, _vars, context) => {
				if (context?.previous !== undefined) {
					utils.settings.getShowResourceMonitor.setData(
						undefined,
						context.previous,
					);
				}
			},
			onSettled: () => {
				utils.settings.getShowResourceMonitor.invalidate();
			},
		});

	return (
		<div className="p-6 max-w-4xl w-full">
			<div className="mb-8">
				<h2 className="text-xl font-semibold">
					<Trans>General</Trans>
				</h2>
				<p className="text-sm text-muted-foreground mt-1">
					<Trans>Configure general app preferences</Trans>
				</p>
			</div>

			<div className="space-y-8">
				{showAppSection && (
					<SettingsSection title={t({ message: "App" })}>
						<div className="rounded-lg border border-border overflow-hidden divide-y divide-border">
							{showConfirmQuit && (
								<div className="flex items-center justify-between gap-6 p-4">
									<div className="space-y-0.5">
										<Label
											htmlFor="confirm-on-quit"
											className="text-sm font-medium"
										>
											<HighlightText
												text={t({
													message: "Confirm before quitting",
												})}
												query={searchQuery}
											/>
										</Label>
										<p className="text-xs text-muted-foreground">
											<Trans>
												Show a confirmation dialog when quitting the app
											</Trans>
										</p>
									</div>
									<Switch
										id="confirm-on-quit"
										checked={confirmOnQuit ?? true}
										onCheckedChange={handleConfirmToggle}
										disabled={isConfirmLoading || setConfirmOnQuit.isPending}
									/>
								</div>
							)}
							{showResourceMonitor && (
								<div className="flex items-center justify-between gap-6 p-4">
									<div className="space-y-0.5">
										<Label
											htmlFor="resource-monitor"
											className="text-sm font-medium"
										>
											<HighlightText
												text={t({
													message: "Resource monitor",
												})}
												query={searchQuery}
											/>
										</Label>
										<p className="text-xs text-muted-foreground">
											<Trans>Show CPU and memory usage in the top bar</Trans>
										</p>
									</div>
									<Switch
										id="resource-monitor"
										checked={resourceMonitorEnabled ?? false}
										onCheckedChange={(enabled) =>
											setShowResourceMonitor.mutate({ enabled })
										}
										disabled={
											isResourceMonitorLoading ||
											setShowResourceMonitor.isPending
										}
									/>
								</div>
							)}
							{showParadevAnywhere && (
								<div className="flex items-center justify-between gap-6 p-4">
									<div className="space-y-0.5">
										<Label
											htmlFor="paradev-anywhere"
											className="text-sm font-medium"
										>
											<HighlightText
												text={t({ message: "Use Paradev anywhere button" })}
												query={searchQuery}
											/>
										</Label>
										<p className="text-xs text-muted-foreground">
											<Trans>
												Show the sidebar button that links to Mobile, Cloud, the
												CLI and Self-hosted.
											</Trans>
										</p>
									</div>
									<Switch
										id="paradev-anywhere"
										checked={paradevAnywhereShown}
										onCheckedChange={(shown) =>
											updateSetting("showParadevAnywhereButton", shown)
										}
									/>
								</div>
							)}
						</div>
					</SettingsSection>
				)}

				{showAgentsSection && (
					<SettingsSection title={t({ message: "Agents and workspaces" })}>
						<div className="rounded-lg border border-border overflow-hidden divide-y divide-border">
							{showAgentSessionPlacement && (
								<AgentSessionPlacementSetting searchQuery={searchQuery} />
							)}
							{showAcpChat && <AcpChatSetting />}
							{showChangesOpenTarget && (
								<div className="flex items-center justify-between gap-6 p-4">
									<div className="space-y-0.5">
										<Label
											htmlFor="changes-open-target"
											className="text-sm font-medium"
										>
											<HighlightText
												text={t({
													message: "Changes open target",
												})}
												query={searchQuery}
											/>
										</Label>
										<p className="text-xs text-muted-foreground">
											<Trans>
												Choose how the Changes view opens from the top bar
											</Trans>
										</p>
									</div>
									<Select
										value={changesOpenTarget}
										onValueChange={(value) =>
											updateSetting(
												"changesOpenTarget",
												value as ChangesOpenTarget,
											)
										}
									>
										<SelectTrigger
											id="changes-open-target"
											className="w-[180px]"
										>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="pane">
												<Trans>Pane in current tab</Trans>
											</SelectItem>
											<SelectItem value="tab">
												<Trans>New tab</Trans>
											</SelectItem>
										</SelectContent>
									</Select>
								</div>
							)}
							{showDictation && (
								<div className="flex items-center justify-between gap-6 p-4">
									<div className="space-y-0.5">
										<Label htmlFor="dictation" className="text-sm font-medium">
											<HighlightText
												text={t({
													message: "Dictation",
												})}
												query={searchQuery}
											/>
										</Label>
										<p className="text-xs text-muted-foreground">
											<Trans>
												Show a microphone in the chat composer. Speech is
												transcribed by ChatGPT when Codex is signed in to it,
												otherwise on your Mac when possible, and otherwise by
												Paradev's servers.
											</Trans>
										</p>
									</div>
									<Switch
										id="dictation"
										checked={dictationEnabled}
										onCheckedChange={(enabled) =>
											updateSetting("dictationEnabled", enabled)
										}
									/>
								</div>
							)}
							{showComposerEnter && (
								<div className="flex items-center justify-between gap-6 p-4">
									<div className="space-y-0.5">
										<Label
											htmlFor="composer-enter"
											className="text-sm font-medium"
										>
											<HighlightText
												text={t({ message: "Enter in the chat composer" })}
												query={searchQuery}
											/>
										</Label>
										<p className="text-xs text-muted-foreground">
											<Trans>
												Choose whether Enter sends your message or adds a new
												line. When it adds a line, ⌘↩︎ sends and ⌘⇧↩︎ steers the
												running turn.
											</Trans>
										</p>
									</div>
									<Select
										value={composerEnterBehavior}
										onValueChange={(value) =>
											updateSetting(
												"composerEnterBehavior",
												value as ComposerEnterBehavior,
											)
										}
									>
										<SelectTrigger
											id="composer-enter"
											className="w-[180px] shrink-0"
										>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="send">
												<Trans>Enter sends</Trans>
											</SelectItem>
											<SelectItem value="newline">
												<Trans>Enter adds a line</Trans>
											</SelectItem>
										</SelectContent>
									</Select>
								</div>
							)}
						</div>
					</SettingsSection>
				)}

				{showTelemetry && (
					<SettingsSection title={t({ message: "Privacy" })}>
						<div className="rounded-lg border border-border overflow-hidden divide-y divide-border">
							<TelemetrySetting />
						</div>
					</SettingsSection>
				)}

				{showStarGithub && <GithubStarRow searchQuery={searchQuery} />}
			</div>
		</div>
	);
}
