import { useFormat } from "@superset/i18n/react";
import type {
	DraftTrigger,
	TriggerProblem,
} from "@superset/shared/automation-triggers";
import type { MachineSize } from "@superset/shared/billing";
import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { nextOccurrenceAfter } from "@superset/shared/rrule";
import type { RouterOutputs } from "@superset/trpc";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import type { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { authClient } from "renderer/lib/auth-client";
import { DevicePicker } from "renderer/routes/_authenticated/components/DashboardNewWorkspaceModal/components/DashboardNewWorkspaceForm/components/DevicePicker";
import type {
	OptionGroupState,
	ProviderOptions,
} from "../../../components/providers/types";
import { RelayOfflineNotice } from "../../../components/RelayOfflineNotice";
import { TriggersEditor } from "../../../components/TriggersEditor";
import { WorkspacePicker } from "../../../components/WorkspacePicker";
import { AutomationTagsPicker } from "./components/AutomationTagsPicker";
import { CloudWorkspacePicker } from "./components/CloudWorkspacePicker";
import { MachineSizePicker } from "./components/MachineSizePicker";
import { SessionModePicker } from "./components/SessionModePicker";

export type AutomationUpdatePatch = Partial<
	Omit<Parameters<typeof apiTrpcClient.automation.update.mutate>[0], "id">
>;

type AutomationDetail = RouterOutputs["automation"]["get"];

export interface ScopeDraft {
	model: string | null;
	v2ProjectId: string | null;
	targetHostId: string | null;
	v2WorkspaceId: string | null;
	cloudWorkspaceId: string | null;
	environmentId: string | null;
	machineSize: MachineSize | null;
	continueAgentSession: boolean;
	reuseWorkspace: boolean;
	tags: string[];
}

interface TriggersCardProps {
	automation: AutomationDetail;
	defaultEnvironmentId: string | null;
	hostId: string | null;
	readOnly?: boolean;
	scope: ScopeDraft;
	onScopeChange: (patch: Partial<ScopeDraft>) => void;
	drafts: DraftTrigger[];
	onEditTriggers: (next: DraftTrigger[]) => void;
	problems: TriggerProblem[];
	options: ProviderOptions;
	optionState: Record<string, OptionGroupState>;
}

export function TriggersCard({
	defaultEnvironmentId,
	automation,
	hostId,
	readOnly,
	scope,
	onScopeChange,
	drafts,
	onEditTriggers,
	problems,
	options,
	optionState,
}: TriggersCardProps) {
	const { formatDateTime } = useFormat();
	const cloud = hostId === CLOUD_HOST_ID;
	const { data: session } = authClient.useSession();
	const { workspaces: cloudWorkspaces } = useCloudWorkspaces();
	const ownCloudWorkspaces = cloudWorkspaces?.filter(
		(row) =>
			isLiveCloudWorkspaceStatus(row.status) &&
			row.createdByUserId === session?.user?.id,
	);
	// Sized to match the sentence chips above, which the pickers don't match by default.
	const SCOPE_CHIP =
		"h-6 gap-1 rounded-md bg-transparent px-1 text-[13px] font-normal hover:bg-foreground/[0.06] hover:text-foreground";

	const renderNextRun = (
		config: Extract<DraftTrigger["config"], { kind: "schedule" }>,
	) => {
		try {
			const next = nextOccurrenceAfter({
				rrule: config.rrule,
				dtstart: new Date(config.dtstart),
				timezone: config.timezone,
				after: new Date(),
			});
			if (!next) return null;
			return (
				<span>
					{"Next run "}
					{formatDateTime(next, {
						weekday: "short",
						month: "short",
						day: "numeric",
						hour: "numeric",
						minute: "2-digit",
						timeZoneName: "short",
						timeZone: config.timezone,
					})}
				</span>
			);
		} catch {
			return null;
		}
	};

	return (
		<div className="flex flex-col gap-1">
			<TriggersEditor
				drafts={drafts}
				onEdit={onEditTriggers}
				problems={problems}
				options={options}
				optionState={optionState}
				organizationId={automation.organizationId}
				renderNextRun={renderNextRun}
				readOnly={readOnly}
			>
				<div className="flex flex-wrap items-center gap-x-0.5 gap-y-1 px-2 pb-1.5 text-[13px] text-muted-foreground">
					<span>on</span>
					<DevicePicker
						className={`${SCOPE_CHIP} max-w-48`}
						hostId={hostId}
						showLocalOnlineState
						disabled={readOnly}
						onSelectHostId={(nextHostId) =>
							onScopeChange(
								nextHostId === scope.targetHostId
									? { targetHostId: nextHostId }
									: {
											targetHostId: nextHostId,
											v2WorkspaceId: null,
											cloudWorkspaceId: null,
											...(nextHostId === CLOUD_HOST_ID
												? {
														v2ProjectId: null,
														environmentId:
															scope.environmentId ?? defaultEnvironmentId,
													}
												: { environmentId: null, machineSize: null }),
										},
							)
						}
					/>
					<span>using</span>
					{cloud ? (
						<CloudWorkspacePicker
							className={SCOPE_CHIP}
							workspaces={ownCloudWorkspaces}
							allWorkspaces={cloudWorkspaces}
							value={scope.cloudWorkspaceId}
							reuse={scope.reuseWorkspace}
							disabled={readOnly}
							onChange={({ cloudWorkspaceId, reuse }) => {
								if (reuse && scope.reuseWorkspace) return;
								onScopeChange({
									cloudWorkspaceId,
									reuseWorkspace: reuse,
									...(cloudWorkspaceId || reuse
										? {}
										: { continueAgentSession: false }),
								});
							}}
						/>
					) : (
						<WorkspacePicker
							className={SCOPE_CHIP}
							hostId={hostId}
							projectId={scope.v2ProjectId}
							value={scope.v2WorkspaceId}
							reuse={scope.reuseWorkspace}
							disabled={readOnly}
							onChange={({ workspaceId: v2WorkspaceId, reuse }) => {
								if (reuse && scope.reuseWorkspace) return;
								onScopeChange({
									v2WorkspaceId,
									reuseWorkspace: reuse,
									...(v2WorkspaceId || reuse
										? {}
										: { continueAgentSession: false }),
									// Denormalized pin: the cloud stores both without a registry lookup.
									...(v2WorkspaceId && hostId
										? {
												targetHostId: hostId,
												v2ProjectId: scope.v2ProjectId,
											}
										: {}),
								});
							}}
						/>
					)}
					{(scope.reuseWorkspace ||
						scope.v2WorkspaceId ||
						scope.cloudWorkspaceId) && (
						<>
							<span>and</span>
							<SessionModePicker
								modelPinned={!!scope.model}
								className={SCOPE_CHIP}
								continueAgentSession={scope.continueAgentSession}
								disabled={readOnly}
								onChange={(continueAgentSession) =>
									onScopeChange({ continueAgentSession })
								}
							/>
						</>
					)}
					{cloud && !scope.cloudWorkspaceId && (
						<MachineSizePicker
							className={SCOPE_CHIP}
							value={scope.machineSize}
							disabled={readOnly}
							onChange={(machineSize) => onScopeChange({ machineSize })}
						/>
					)}
					{!(scope.v2WorkspaceId ?? scope.cloudWorkspaceId) && (
						<>
							<span>tagged</span>
							<AutomationTagsPicker
								className={SCOPE_CHIP}
								tags={scope.tags}
								projectId={scope.v2ProjectId}
								disabled={readOnly}
								onChange={(tags) => onScopeChange({ tags })}
							/>
						</>
					)}
				</div>
			</TriggersEditor>
			<RelayOfflineNotice hostId={hostId} className="mt-1" />
		</div>
	);
}
