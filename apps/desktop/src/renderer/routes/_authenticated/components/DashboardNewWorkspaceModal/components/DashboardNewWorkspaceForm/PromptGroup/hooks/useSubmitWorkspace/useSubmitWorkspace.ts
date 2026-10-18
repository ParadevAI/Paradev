import { useLingui } from "@lingui/react/macro";
import { draftText } from "@superset/chat-ui/PromptInput";
import { errorMessage } from "@superset/i18n/errors";
import { isCloudUsageRefusal } from "@superset/shared/billing";
import { startableCloudEnvironments } from "@superset/shared/cloud-environments";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { toast } from "@superset/ui/sonner";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useMatchRoute } from "renderer/hooks/useMatchRoute";
import { useResolveOpenAsChat } from "renderer/hooks/useResolveOpenAsChat";
import { cloudTrpcClient } from "renderer/lib/cloud-trpc";
import { draftLinkedContext } from "renderer/routes/_authenticated/components/AgentComposer/utils/linkedContextChips";
import { useCreateCloudWorkspace } from "renderer/routes/_authenticated/hooks/useCreateCloudWorkspace";
import { useNewWorkspaceDraftStore } from "renderer/stores/new-workspace-draft";
import type { NewWorkspacePromptContextApi } from "renderer/stores/new-workspace-prompt-context";
import { usePromptHistoryStore } from "renderer/stores/prompt-history";
import { useWorkspaceCreates } from "renderer/stores/workspace-creates";
import { useDashboardNewWorkspaceDraft } from "../../../../../DashboardNewWorkspaceDraftContext";
import type { OpenWorkspaceTarget } from "../../components/CompareBaseBranchPicker";
import type { WorkspaceCreateAgent } from "../../types";
import type { UseUploadAttachmentsApi } from "../useUploadAttachments";
import { resolveNames } from "./resolveNames";
import { launchEffort } from "./utils/launchEffort";

interface Overrides {
	cloudEnvironmentId?: string;
	cloudPrompt?: (typed: string) => string;
	ignoreDraft?: boolean;
	cloudAgent?: WorkspaceCreateAgent;
	fromOnboarding?: boolean;
	openTarget?: OpenWorkspaceTarget;
}

/**
 * Submits a workspace create against the new `workspaces.create` host
 * procedure. Attachment uploads run optimistically through `useUploadAttachments`
 * — submit only blocks on whatever uploads are still in flight, then dispatches
 * the create with the resulting `attachmentIds` on the agent launch sugar.
 *
 * Passing an `openTarget` opens that existing branch/worktree (or creates the
 * typed branch) instead of a fresh one — the prompt and agent still launch.
 */
export function useSubmitWorkspace(
	projectId: string | null,
	selectedAgent: WorkspaceCreateAgent,
	selectedPresetId: string | null,
	selectedModel: string | null,
	selectedEffort: string | null,
	selectedMode: string | null,
	uploadAttachments: UseUploadAttachmentsApi,
	promptContext: NewWorkspacePromptContextApi,
	cloudEnvironmentId: string | null = null,
	hostId: string | null = null,
	isSession = false,
	hostLaunchesChatWithEffort = false,
) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const matchRoute = useMatchRoute();
	const { closeAndResetDraft, closeModal, draft } =
		useDashboardNewWorkspaceDraft();
	const prompt = draftText(draft.promptDraft);
	const { issues: linkedIssues, pr: linkedPR } = useMemo(
		() => draftLinkedContext(draft.promptDraft),
		[draft.promptDraft],
	);
	const { submit } = useWorkspaceCreates();
	const activeOrganizationId = useActiveOrganizationId();
	const resolveOpenAsChat = useResolveOpenAsChat();
	const { create: createCloudWorkspace } = useCreateCloudWorkspace();
	const router = useRouter();

	// Submit is reachable from Cmd+Enter, the editor's Enter handler, and the
	// create button, and it awaits uploads / environment lookup / prompt
	// context before anything observable changes — the create's pending state
	// is still false in that window, so without this latch a quick second
	// Cmd+Enter created a second workspace. Released in `finally` so a submit
	// that failed validation or errored can be retried.
	const inFlightRef = useRef(false);
	const [isSubmitting, setIsSubmitting] = useState(false);

	const submitWorkspaceInner = useCallback(
		async (overrides?: Overrides): Promise<boolean> => {
			const isCloud = hostId === CLOUD_HOST_ID;
			// A cloud workspace clones the one cloud repo, so it has no use for a
			// project — and the create surface hides the project picker when cloud
			// is the target, which would make this an unanswerable error.
			if (!projectId && !isSession && !isCloud) {
				toast.error(
					t({
						message: "Select a project first",
					}),
				);
				return false;
			}
			if (isSession && linkedPR !== null) {
				toast.error(
					t({
						message: "Checking out a PR requires a project",
					}),
				);
				return false;
			}
			if (!activeOrganizationId) {
				toast.error(
					t({
						message: "No active organization",
					}),
				);
				return false;
			}

			if (!hostId) {
				toast.error(
					t({
						message: "No active host",
					}),
				);
				return false;
			}

			const ignoreDraft = overrides?.ignoreDraft === true;
			const openTarget = overrides?.openTarget;
			const { readyIds: attachmentIds, errors } = ignoreDraft
				? { readyIds: [], errors: [] }
				: await uploadAttachments.awaitUploads();
			if (errors.length > 0) {
				const first = errors[0];
				toast.error(
					first.filename
						? t({
								message: `Attachment upload failed (${first.filename}): ${first.message}`,
							})
						: t({
								message: `Attachment upload failed: ${first.message}`,
							}),
				);
				return false;
			}

			const { branchName, workspaceName } = ignoreDraft
				? { branchName: null, workspaceName: null }
				: resolveNames(draft);

			// Cloud workspaces are provisioned by the API, not the local host, so
			// they bypass the host `workspaces.create` path entirely.
			if (isCloud) {
				let startedId: string | null = null;
				let restoreDraft = () => {};
				try {
					// Checked against the live list so a stale draft can't start a
					// vanished environment.
					const requestedEnvironmentId =
						overrides?.cloudEnvironmentId ?? cloudEnvironmentId;
					const environmentId = requestedEnvironmentId
						? startableCloudEnvironments(
								await cloudTrpcClient.environment.list.query({
									organizationId: activeOrganizationId,
								}),
							).find((row) => row.id === requestedEnvironmentId)?.id
						: undefined;
					if (!environmentId) {
						toast.error(
							t({
								message:
									"Add an environment in Settings before creating a cloud workspace",
							}),
						);
						return false;
					}
					// A typed name wins; otherwise the API names it from the prompt,
					// since nothing about a cloud workspace runs on this device.
					// Same rule as a local create: an agent launches only when there
					// is something to say to it. Attachments were uploaded to cloud
					// storage rather than a host, so the ids here are `files.id`s the
					// sandbox resolves and pulls once it is up.
					const userPrompt = overrides?.cloudPrompt?.(prompt) ?? prompt;
					const cloudLinkedPR = ignoreDraft ? null : linkedPR;
					const cloudLinkedIssues = ignoreDraft ? [] : linkedIssues;
					const cloudAgent = overrides?.cloudAgent ?? selectedAgent;
					const isSelectedAgent = cloudAgent === selectedAgent;
					const wantCloudAgent =
						cloudAgent !== "none" &&
						(!!userPrompt.trim() ||
							cloudLinkedPR !== null ||
							cloudLinkedIssues.length > 0);
					const cloudPrompt = wantCloudAgent
						? await promptContext.build({
								userPrompt,
								linkedPR: cloudLinkedPR,
								linkedIssues: cloudLinkedIssues,
								timeoutMs: 2000,
							})
						: null;
					// Linked PR and issue bodies can push this past the create input's
					// 20,000-character cap.
					const launchPrompt =
						(cloudPrompt ?? userPrompt).trim().slice(0, 20_000) || undefined;
					await createCloudWorkspace(
						{
							organizationId: activeOrganizationId,
							environmentId,
							name: workspaceName ?? undefined,
							prompt: launchPrompt,
							typedPrompt: userPrompt.trim().slice(0, 20_000) || undefined,
							taskIds: cloudLinkedIssues
								.flatMap((issue) =>
									issue.source === "internal" && issue.taskId
										? [issue.taskId]
										: [],
								)
								.slice(0, 10),
							branch:
								openTarget?.branchName ??
								draft.baseBranch ??
								branchName ??
								undefined,
							...(overrides?.fromOnboarding ? { fromOnboarding: true } : {}),
							...(projectId && !isSession
								? { analyticsProjectId: projectId }
								: {}),
							...(attachmentIds.length > 0
								? { attachmentFileIds: attachmentIds }
								: {}),
							...(wantCloudAgent
								? {
										agent: cloudAgent,
										...(isSelectedAgent
											? {
													model: selectedModel ?? undefined,
													effort: selectedEffort ?? undefined,
													mode: selectedMode ?? undefined,
												}
											: {}),
									}
								: {}),
						},
						{
							prompt: launchPrompt,
							modelId: isSelectedAgent ? selectedModel : null,
							effortId: isSelectedAgent ? selectedEffort : null,
							modeId: isSelectedAgent ? selectedMode : null,
						},
						(workspaceId) => {
							startedId = workspaceId;
							if (!ignoreDraft) {
								const before = useNewWorkspaceDraftStore.getState();
								restoreDraft = () =>
									useNewWorkspaceDraftStore.setState((state) =>
										state.promptDraft.length === 0
											? { ...before, resetKey: state.resetKey + 1 }
											: state,
									);
								before.resetDraft();
							}
							closeModal();
							void navigate({
								to: "/workspace/$workspaceId",
								params: { workspaceId },
							}).catch((error) => {
								console.error(
									"[useSubmitWorkspace] failed to open cloud workspace",
									error,
								);
							});
						},
					);
					return true;
				} catch (error) {
					restoreDraft();
					if (
						startedId &&
						router.state.location.pathname === `/workspace/${startedId}`
					) {
						void navigate({ to: "/new-workspace" });
					}
					toast.error(
						errorMessage(
							error,
							t({
								message: "Could not create cloud workspace",
							}),
						),
						isCloudUsageRefusal(error)
							? {
									action: {
										label: t({ message: "Open billing" }),
										onClick: () => {
											void navigate({ to: "/settings/billing" });
										},
									},
								}
							: undefined,
					);
				}
				return false;
			}

			// An explicit branch to open wins over a linked PR and the checkout pill.
			const isPrCheckout = !openTarget && linkedPR !== null;
			// A PR always needs its own worktree; otherwise the picker decides.
			const isLocalCheckout =
				!openTarget && !isPrCheckout && draft.checkout === "local";

			const linkedTaskId = linkedIssues.find(
				(issue) => issue.source === "internal" && issue.taskId,
			)?.taskId;

			const hasAnyContext =
				!!prompt.trim() ||
				linkedPR !== null ||
				linkedIssues.length > 0 ||
				attachmentIds.length > 0;
			const wantAgent = selectedAgent !== "none" && hasAnyContext;

			const finalPrompt = wantAgent
				? await promptContext.build({
						userPrompt: prompt,
						linkedPR: linkedPR,
						linkedIssues: linkedIssues,
						timeoutMs: 2000,
					})
				: null;

			const openAsChat =
				wantAgent && (await resolveOpenAsChat(selectedPresetId));
			const agents = wantAgent
				? [
						{
							agent: selectedAgent,
							prompt: finalPrompt ?? "",
							attachmentIds:
								attachmentIds.length > 0 ? attachmentIds : undefined,
							model: selectedModel ?? undefined,
							effort: launchEffort(selectedEffort, {
								openAsChat,
								hostLaunchesChatWithEffort,
							}),
							mode: selectedMode ?? undefined,
							...(openAsChat ? { surface: "chat" as const } : {}),
						},
					]
				: undefined;

			// PR path supplies a name (PR title) so the in-flight UI has
			// something to show immediately. Branch path leaves both `name`
			// and `branch` undefined when the user didn't type — a typed name
			// seeds the branch slug; otherwise the server creates with a
			// friendly random and AI-renames once names arrive.
			const prName = isPrCheckout
				? linkedPR?.title || `PR #${linkedPR?.prNumber}`
				: undefined;

			const trimmedPrompt = prompt.trim();
			const namingPrompt = openAsChat
				? (finalPrompt ?? trimmedPrompt).trim().slice(0, 20_000) || undefined
				: !wantAgent && trimmedPrompt
					? trimmedPrompt
					: undefined;
			const namingAgent = openAsChat ? selectedAgent : undefined;
			const workspaceId = crypto.randomUUID();
			const snapshot = isSession
				? {
						id: workspaceId,
						projectId: null,
						name: workspaceName ?? undefined,
						agents,
						namingPrompt,
						namingAgent,
					}
				: openTarget
					? {
							id: workspaceId,
							projectId: projectId as string,
							name: workspaceName ?? openTarget.branchName,
							branch: openTarget.branchName,
							// Only used when the branch doesn't exist yet and gets created.
							baseBranch: draft.baseBranch ?? undefined,
							...(openTarget.worktreePath
								? { worktreePath: openTarget.worktreePath }
								: {}),
							taskId: linkedTaskId,
							agents,
						}
					: isLocalCheckout
						? {
								id: workspaceId,
								projectId: projectId as string,
								checkout: "local" as const,
								name: workspaceName ?? undefined,
								taskId: linkedTaskId,
								agents,
								namingPrompt,
								namingAgent,
							}
						: {
								id: workspaceId,
								projectId: projectId as string,
								name: isPrCheckout ? prName : (workspaceName ?? undefined),
								branch: isPrCheckout ? undefined : (branchName ?? undefined),
								skipBranchPrefix:
									!isPrCheckout &&
									branchName !== null &&
									draft.branchNameFromProvider
										? true
										: undefined,
								pr: isPrCheckout ? linkedPR?.prNumber : undefined,
								baseBranch: draft.baseBranch ?? undefined,
								taskId: linkedTaskId,
								agents,
								namingPrompt: isPrCheckout ? undefined : namingPrompt,
								namingAgent: isPrCheckout ? undefined : namingAgent,
							};

			if (trimmedPrompt) {
				usePromptHistoryStore.getState().recordPrompt(trimmedPrompt);
			}

			closeAndResetDraft();
			const { completed } = submit({ hostId, snapshot });
			void navigate({
				to: "/workspace/$workspaceId",
				params: { workspaceId },
			}).catch((error) => {
				console.error("[useSubmitWorkspace] failed to open workspace", error);
			});

			const isViewingOptimisticWorkspace = () => {
				const workspaceMatch = matchRoute({
					to: "/workspace/$workspaceId",
				});
				return (
					workspaceMatch !== false && workspaceMatch.workspaceId === workspaceId
				);
			};

			void completed.then((outcome) => {
				if (!outcome.ok) return;

				// The server can resolve the optimistic workspace to a different
				// canonical id; follow it only if we're still on the optimistic route.
				if (outcome.workspaceId === workspaceId) return;
				if (!isViewingOptimisticWorkspace()) return;
				void navigate({
					to: "/workspace/$workspaceId",
					params: { workspaceId: outcome.workspaceId },
					replace: true,
				}).catch((error) => {
					console.error(
						"[useSubmitWorkspace] failed to redirect workspace",
						error,
					);
				});
			});
			return true;
		},
		[
			activeOrganizationId,
			resolveOpenAsChat,
			selectedPresetId,
			closeAndResetDraft,
			closeModal,
			createCloudWorkspace,
			draft,
			prompt,
			linkedIssues,
			linkedPR,
			isSession,
			matchRoute,
			hostId,
			navigate,
			router,
			projectId,
			promptContext,
			selectedAgent,
			selectedModel,
			selectedEffort,
			selectedMode,
			submit,
			t,
			uploadAttachments,
			cloudEnvironmentId,
			hostLaunchesChatWithEffort,
		],
	);

	const submitWorkspace = useCallback(
		async (overrides?: Overrides): Promise<boolean> => {
			if (inFlightRef.current) return false;
			inFlightRef.current = true;
			setIsSubmitting(true);
			try {
				return await submitWorkspaceInner(overrides);
			} finally {
				inFlightRef.current = false;
				setIsSubmitting(false);
			}
		},
		[submitWorkspaceInner],
	);

	// Spans the whole submit — pending uploads, the cloud environment lookup,
	// and the create itself — so the submit control reads busy for exactly the
	// window in which a second activation would be dropped.
	return { submitWorkspace, isCreating: isSubmitting };
}
