import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useCloudWorkspacesEnabled } from "renderer/hooks/useCloudWorkspacesEnabled";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

export type MovableWorkspace = {
	id: string;
	hostId: string;
	projectId: string | null;
	name: string;
};

export type WorkspaceMoveDirection = "to-cloud" | "to-computer";

const selectIds = (rows: { id: string }[]) => rows.map((row) => row.id);
const selectMachineIds = (hosts: { machineId: string }[]) =>
	hosts.map((host) => host.machineId);

/**
 * Every sidebar row calls this, so it reads only id lists, which keep their
 * identity across refetches: a refetch must not re-render every row.
 */
export function useWorkspaceMoveDirections(
	hostId: string,
): WorkspaceMoveDirection[] {
	const cloudEnabled = useCloudWorkspacesEnabled();
	const movesEnabled = useFeatureFlagEnabled(FEATURE_FLAGS.WORKSPACE_MOVES);
	const { machineId } = useLocalHostService();
	const organizationId = useActiveOrganizationId();
	const input = { organizationId: organizationId ?? "" };
	const enabled = !!organizationId && movesEnabled === true;
	const { data: rosterIds } = cloudTrpc.host.roster.useQuery(input, {
		enabled,
		select: selectMachineIds,
	});
	const { data: cloudIds } = cloudTrpc.cloudWorkspace.list.useQuery(input, {
		enabled: enabled && cloudEnabled === true,
		select: selectIds,
	});
	if (!movesEnabled) return [];
	const directions: WorkspaceMoveDirection[] = [];
	const isLocal = hostId === machineId;
	const sandboxIds = cloudEnabled ? (cloudIds ?? []) : [];
	const computers = (rosterIds ?? []).filter((id) => !sandboxIds.includes(id));
	const onOwnComputer = isLocal || computers.includes(hostId);
	if (onOwnComputer && cloudEnabled) directions.push("to-cloud");
	const hasOtherComputer = computers.some((id) => id !== hostId);
	if (!isLocal || hasOtherComputer) {
		directions.push("to-computer");
	}
	return directions;
}
