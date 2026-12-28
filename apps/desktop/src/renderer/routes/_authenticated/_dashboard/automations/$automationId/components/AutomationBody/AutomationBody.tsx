import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import type { DraftTrigger } from "@superset/shared/automation-triggers";
import { isMachineSize } from "@superset/shared/billing";
import { isCloudAgentId } from "@superset/shared/cloud-agent-launch";
import { startableCloudEnvironments } from "@superset/shared/cloud-environments";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import type { RouterOutputs } from "@superset/trpc";
import { Avatar } from "@superset/ui/atoms/Avatar";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { Switch } from "@superset/ui/switch";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";
import {
	LuArchive,
	LuHistory,
	LuSettings2,
	LuTriangleAlert,
} from "react-icons/lu";
import { EmojiTextInput } from "renderer/components/EmojiTextInput";
import { RichText } from "renderer/components/RichText";
import { useRecentProjects } from "renderer/hooks/host-projects/useRecentProjects";
import { useCloudAgentChoices } from "renderer/hooks/useCloudAgentChoices";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { ModelPicker } from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker";
import { useWorkspaceHostOptions } from "renderer/routes/_authenticated/components/DashboardNewWorkspaceModal/components/DashboardNewWorkspaceForm/components/DevicePicker/hooks/useWorkspaceHostOptions/useWorkspaceHostOptions";
import { AgentPicker } from "../../../components/AgentPicker";
import { ProjectPicker } from "../../../components/ProjectPicker";
import { useProviderConnections } from "../../../components/providers/useProviderConnections";
import { useProviderOptions } from "../../../components/providers/useProviderOptions";
import { useAutomationAgentChoices } from "../../../hooks/useAutomationAgentChoices";
import { useProjectFileSearch } from "../../../hooks/useProjectFileSearch";
import {
	matchAgentChoice,
	portableAgentValue,
} from "../../../utils/agentIdentity";
import type { AutomationEditActions } from "../AutomationDetailHeader";
import { type ScopeDraft, TriggersCard } from "../TriggersCard";
import { EnvironmentPicker } from "./components/EnvironmentPicker";
import {
	type AutomationDraft,
	useAutomationDraft,
} from "./hooks/useAutomationDraft";
import { useAutomationModels } from "./hooks/useAutomationModels";

type DetailTab = "settings" | "runs";

export function AutomationBody({
	renderHeader,
	ownerImage,
	automation,
	previousRuns,
	ownerName,
	readOnly: notOwner,
	onToggleEnabled,
	toggleDisabled,
	onRestore,
	onDelete,
	restoreDisabled,
	renderHistory,
}: {
	/** `get` output plus the prompt body, which rides its own procedure. */
	automation: RouterOutputs["automation"]["get"] & { prompt: string };
	previousRuns: ReactNode;
	ownerName?: string | null;
	ownerImage?: string | null;
	renderHeader: (actions: AutomationEditActions) => ReactNode;
	readOnly?: boolean;
	onToggleEnabled: (enabled: boolean) => void;
	toggleDisabled?: boolean;
	/** Omitted when the viewer may not restore an archived automation. */
	onRestore?: () => void;
	onDelete?: () => void;
	restoreDisabled?: boolean;
	renderHistory: (hasUnsavedPrompt: boolean) => ReactNode;
}) {
	const { t } = useLingui();
	const archived = automation.archivedAt !== null;
	const readOnly = notOwner || archived;
	const [tab, setTab] = useState<DetailTab>("settings");
	const queryClient = useQueryClient();
	const utils = cloudTrpc.useUtils();

	const [awaitingIds, setAwaitingIds] = useState<DraftTrigger[] | null>(null);
	const [selectionBase, setSelectionBase] = useState<
		RouterOutputs["automation"]["get"] | null
	>(null);

	const refreshDetails = async (submitted?: DraftTrigger[]) => {
		try {
			await utils.automation.get.invalidate({ id: automation.id }, undefined, {
				throwOnError: true,
			});
			setAwaitingIds(null);
		} catch {
			// The write committed. Replaying new triggers without their assigned IDs replaces them.
			if (submitted) setAwaitingIds(submitted);
		}
	};

	const {
		accounts,
		isPending: connectionsPending,
		isUnavailable: connectionsUnavailable,
		retry: retryConnections,
	} = useProviderConnections(automation.organizationId);
	const knownConnectionIds = useMemo(
		() =>
			connectionsPending || connectionsUnavailable
				? undefined
				: Object.values(accounts).flatMap((list) =>
						(list ?? []).map((account) => account.id),
					),
		[accounts, connectionsPending, connectionsUnavailable],
	);

	const updateMutation = useMutation({
		mutationFn: async (patch: Partial<AutomationDraft>) => {
			const id = automation.id;
			if (
				patch.triggers &&
				!knownConnectionIds &&
				(automation.triggers.some((trigger) => trigger.connectionId) ||
					patch.triggers.some((trigger) => trigger.connectionId))
			) {
				throw new Error(t({ message: "Couldn't check connected accounts." }));
			}
			if (patch.model !== undefined && selectionBase) {
				const latest = await utils.automation.get.fetch(
					{ id },
					{ staleTime: 0 },
				);
				if (
					latest.agent !== selectionBase.agent ||
					latest.targetHostId !== selectionBase.targetHostId ||
					latest.v2ProjectId !== selectionBase.v2ProjectId ||
					latest.v2WorkspaceId !== selectionBase.v2WorkspaceId ||
					latest.cloudWorkspaceId !== selectionBase.cloudWorkspaceId ||
					latest.environmentId !== selectionBase.environmentId
				) {
					throw new Error(
						t({
							message:
								"The automation changed elsewhere. Review your selection before saving again.",
						}),
					);
				}
			}
			return apiTrpcClient.automation.update.mutate({ id, ...patch });
		},
		onSuccess: async ({ prompt, ...settings }, patch) => {
			const key = { id: automation.id };
			utils.automation.get.setData(
				key,
				(current) =>
					current && {
						...current,
						...settings,
						scheduleText: settings.scheduleText ?? current.scheduleText,
						triggers: current.triggers,
					},
			);
			utils.automation.getPrompt.setData(key, { ...key, prompt });
			await Promise.all([
				refreshDetails(patch.triggers),
				utils.automation.getPrompt.invalidate(key),
				utils.automation.list.invalidate(),
				queryClient.invalidateQueries({
					queryKey: ["automation-versions", automation.id],
				}),
			]);
		},
		onError: (error) =>
			toast.error(
				errorMessage(
					error,
					t({
						message: "Failed to update automation",
					}),
				),
			),
	});

	const saved = useMemo(
		() => ({
			name: automation.name,
			prompt: automation.prompt,
			agent: automation.agent,
			model: automation.model ?? null,
			targetHostId: automation.targetHostId,
			v2ProjectId: automation.v2ProjectId,
			v2WorkspaceId: automation.v2WorkspaceId,
			cloudWorkspaceId: automation.cloudWorkspaceId,
			environmentId: automation.environmentId,
			machineSize: isMachineSize(automation.machineSize)
				? automation.machineSize
				: null,
			tags: automation.tags,
			continueAgentSession: automation.continueAgentSession,
			reuseWorkspace: automation.reuseWorkspace,
			triggers:
				awaitingIds ??
				automation.triggers.map((trigger) => ({
					id: trigger.id,
					connectionId: trigger.connectionId,
					config: trigger.config as DraftTrigger["config"],
				})),
		}),
		[automation, awaitingIds],
	);

	const {
		draft,
		dirty,
		promptEdited,
		saving,
		shownProblems,
		banner,
		edit,
		editTriggers,
		save,
		discard,
	} = useAutomationDraft(
		saved,
		async ({ v2WorkspaceId, cloudWorkspaceId, ...next }) => {
			// A run may have kept a workspace since this page loaded; resending
			// the stale pin would drop it.
			await updateMutation.mutateAsync({
				...next,
				...(v2WorkspaceId !== undefined && v2WorkspaceId !== saved.v2WorkspaceId
					? { v2WorkspaceId }
					: {}),
				...(cloudWorkspaceId !== undefined &&
				cloudWorkspaceId !== saved.cloudWorkspaceId
					? { cloudWorkspaceId }
					: {}),
			});
			toast.success(
				t({
					message: "Automation saved",
				}),
			);
			// Saving may have joined channels, which flips `botMember`.
			optionState.slack?.refetch();
		},
		knownConnectionIds,
	);

	const { options, state: optionState } = useProviderOptions(
		automation.organizationId,
		draft.triggers,
	);

	const searchFiles = useProjectFileSearch({
		hostId: draft.targetHostId,
		projectId: draft.v2ProjectId,
	});

	const recentProjects = useRecentProjects();
	const selectedProject = recentProjects.find(
		(project) => project.id === draft.v2ProjectId,
	);
	const { data: environmentRows } = cloudTrpc.environment.list.useQuery({
		organizationId: automation.organizationId,
	});
	const environments = startableCloudEnvironments(environmentRows ?? []);
	const { localHostId } = useWorkspaceHostOptions();
	const hostId = draft.targetHostId ?? localHostId ?? null;
	const { agents: hostAgents, isFetched: hostAgentsFetched } =
		useAutomationAgentChoices(hostId);
	const cloudAgents = useCloudAgentChoices();
	const selectedAgent = matchAgentChoice(hostAgents, draft.agent);
	const selectedAgentId = selectedAgent?.id ?? draft.agent;
	const [modelPickerOpen, setModelPickerOpen] = useState(false);
	const { modelAgents, configOptions } = useAutomationModels(
		hostAgents,
		selectedAgentId,
		draft,
		hostId,
		readOnly,
	);
	const selectAgent = (agent: string, model?: string) => {
		if (model !== undefined) setSelectionBase(automation);
		else if (agent !== draft.agent) setSelectionBase(null);
		edit({
			agent,
			...(model !== undefined ? { model: model || null } : {}),
			...(!draft.targetHostId && hostId ? { targetHostId: hostId } : {}),
		});
	};
	// Only warn once the host's terminal configs have loaded — the Superset
	// chat entry is flag-gated, so list length alone can't tell "not loaded
	// yet / host unreachable" apart from "agent missing".
	const agentMissing =
		hostAgentsFetched && hostAgents.length > 0 && !selectedAgent;

	return (
		<>
			{renderHeader({ dirty, saving, discard, save })}
			{renderHistory(promptEdited || saving)}
			<div className="flex-1 overflow-y-auto px-12 py-8">
				{/* Full width, not a centered max-w column: a Slack sentence is wider
			    than 3xl and would wrap onto a second line, shifting the rows below
			    every time one renders. */}
				<div className="flex w-full flex-col">
					<div className="mb-1.5 flex items-start">
						<EmojiTextInput
							value={draft.name}
							onChange={(next) => edit({ name: next })}
							editable={!readOnly}
							onBlur={(next) => {
								if (readOnly) return;
								const name = next.trim() || automation.name;
								if (name !== draft.name) edit({ name });
							}}
							placeholder={t({
								message: "Automation title",
							})}
							className="min-w-0 flex-1 text-2xl font-medium"
						/>
					</div>
					<div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted-foreground">
						<div className="flex shrink-0 items-center gap-2">
							<Switch
								checked={automation.enabled}
								onCheckedChange={onToggleEnabled}
								disabled={readOnly || toggleDisabled}
								aria-label={
									automation.enabled
										? t({
												message: "Pause automation",
											})
										: t({
												message: "Resume automation",
											})
								}
							/>
							<span className="text-muted-foreground">
								{automation.enabled ? (
									<Trans>Active</Trans>
								) : (
									<Trans>Paused</Trans>
								)}
							</span>
						</div>
						<span className="h-3.5 w-px shrink-0 bg-border" />
						{hostId === CLOUD_HOST_ID ? (
							<EnvironmentPicker
								className="h-7 max-w-[45%] px-1.5 text-[13px]"
								environments={environments}
								value={draft.environmentId}
								disabled={readOnly}
								onChange={(environmentId) => edit({ environmentId })}
							/>
						) : (
							<ProjectPicker
								className="h-7 max-w-[45%] px-1.5 text-[13px]"
								selectedProject={selectedProject}
								sessionSelected={draft.v2ProjectId === null}
								recentProjects={recentProjects}
								disabled={readOnly}
								onSelectProject={(v2ProjectId) => {
									if (v2ProjectId !== draft.v2ProjectId)
										edit({ v2ProjectId, v2WorkspaceId: null });
								}}
							/>
						)}
						{ownerName && (
							<>
								<span className="h-3.5 w-px shrink-0 bg-border" />
								<div
									className="flex min-w-0 max-w-[35%] items-center gap-1.5"
									title={ownerName}
								>
									<Avatar size="xs" fullName={ownerName} image={ownerImage} />
									<span className="truncate">{ownerName}</span>
								</div>
							</>
						)}
						<Button
							type="button"
							size="sm"
							variant="ghost"
							className="ml-auto h-7 gap-1.5 px-2 text-[13px] font-normal"
							onClick={() => setTab(tab === "settings" ? "runs" : "settings")}
						>
							{tab === "settings" ? (
								<>
									<LuHistory className="size-3.5" />
									<Trans>Run History</Trans>
								</>
							) : (
								<>
									<LuSettings2 className="size-3.5" />
									<Trans>Settings</Trans>
								</>
							)}
						</Button>
					</div>
					{banner && (
						<p className="mt-2 flex min-w-0 items-center gap-1.5 text-[13px] text-amber-600 dark:text-amber-400">
							<LuTriangleAlert className="size-3.5 shrink-0" />
							<span>{banner}</span>
						</p>
					)}
					{archived ? (
						<div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
							<LuArchive className="size-3.5 shrink-0" />
							<span className="select-text cursor-text">
								<Trans>This automation is archived. It does not run.</Trans>
							</span>
							{onRestore && (
								<Button
									variant="outline"
									size="sm"
									className="h-6 px-2 text-xs"
									disabled={restoreDisabled}
									onClick={onRestore}
								>
									<Trans>Restore</Trans>
								</Button>
							)}
							{onDelete && (
								<Button
									variant="ghost"
									size="sm"
									className="h-6 px-2 text-xs text-destructive hover:text-destructive"
									disabled={restoreDisabled}
									onClick={onDelete}
								>
									<Trans>Delete permanently</Trans>
								</Button>
							)}
						</div>
					) : (
						notOwner && (
							<p className="select-text cursor-text mt-2 text-xs text-muted-foreground">
								<Trans>
									Owned by{" "}
									{ownerName ??
										t({
											message: "a teammate",
										})}
									. Only they can edit this automation.
								</Trans>
							</p>
						)
					)}

					<div className="mt-7 flex flex-col">
						{tab === "settings" && connectionsUnavailable && (
							<output className="flex items-center gap-2 text-xs text-muted-foreground">
								<Trans>Couldn't check connected accounts.</Trans>
								<Button variant="outline" size="sm" onClick={retryConnections}>
									<Trans>Try again</Trans>
								</Button>
							</output>
						)}
						{tab === "settings" ? (
							<fieldset disabled={readOnly} className="contents">
								{awaitingIds && (
									<div className="flex items-center gap-2 text-xs text-muted-foreground">
										<Trans>Automation saved</Trans>
										<Button
											size="sm"
											variant="outline"
											onClick={() => void refreshDetails()}
											disabled={saving}
										>
											<Trans>Refresh</Trans>
										</Button>
									</div>
								)}
								<TriggersCard
									defaultEnvironmentId={environments[0]?.id ?? null}
									automation={automation}
									hostId={hostId}
									readOnly={readOnly || saving || !!awaitingIds}
									scope={{
										model: draft.model,
										v2ProjectId: draft.v2ProjectId,
										targetHostId: draft.targetHostId,
										v2WorkspaceId: draft.v2WorkspaceId,
										cloudWorkspaceId: draft.cloudWorkspaceId,
										environmentId: draft.environmentId,
										machineSize: draft.machineSize,
										tags: draft.tags,
										continueAgentSession: draft.continueAgentSession,
										reuseWorkspace: draft.reuseWorkspace,
									}}
									onScopeChange={(patch: Partial<ScopeDraft>) =>
										edit({
											...patch,
											...(patch.targetHostId === CLOUD_HOST_ID &&
											!isCloudAgentId(draft.agent)
												? { agent: cloudAgents[0]?.id ?? draft.agent }
												: {}),
										})
									}
									drafts={draft.triggers}
									onEditTriggers={editTriggers}
									problems={shownProblems}
									options={options}
									optionState={optionState}
								/>

								<span className="mt-7 mb-2 text-sm font-medium">
									<Trans>Instructions</Trans>
								</span>
								<div className="flex flex-col rounded-xl border border-border bg-card/40">
									<div className="min-h-[240px] px-4 py-3">
										<RichText
											value={draft.prompt}
											// No onSave: it fires on blur, which would save twice.
											onChange={(next: string) => edit({ prompt: next })}
											editable={!readOnly}
											placeholder={t({
												message: "Add prompt e.g. look for crashes in $sentry",
											})}
											searchFiles={searchFiles}
										/>
									</div>
									<div className="flex flex-wrap items-center justify-between gap-1 px-2.5 pb-2.5">
										<AgentPicker
											hostId={hostId}
											disabled={readOnly || saving}
											value={draft.agent}
											onChange={selectAgent}
										/>
										<ModelPicker
											key={selectedAgentId}
											disabled={readOnly || saving}
											configOptions={configOptions}
											open={modelPickerOpen}
											onOpenChange={setModelPickerOpen}
											onSelect={(_, model) => {
												if (model) selectAgent(draft.agent, model);
												else {
													setSelectionBase(automation);
													edit({ model: null });
												}
											}}
											agentSwitcher={{
												currentPresetId: selectedAgentId,
												agents: modelAgents,
												onSwitch: (agentId, model) => {
													const agent = hostAgents.find(
														(entry) => entry.id === agentId,
													);
													if (agent)
														selectAgent(
															portableAgentValue(hostAgents, agent),
															model.id,
														);
												},
											}}
										/>
									</div>
								</div>
								{agentMissing && (
									<p className="select-text cursor-text mt-2 text-xs text-amber-600 dark:text-amber-500">
										<Trans>
											This agent no longer exists on the selected device (its
											agents may have been reset). Runs will fail until you pick
											a new one.
										</Trans>
									</p>
								)}
							</fieldset>
						) : (
							previousRuns
						)}
					</div>
				</div>
			</div>
		</>
	);
}
