interface WorkspaceHostScope {
	scopedHostId: string | null | undefined;
	machineId: string | null;
	hosts: readonly { machineId: string }[];
	settled: boolean;
}

export function isMissingWorkspaceHost({
	scopedHostId,
	machineId,
	hosts,
	settled,
}: WorkspaceHostScope): boolean {
	return (
		settled &&
		scopedHostId != null &&
		scopedHostId !== machineId &&
		!hosts.some((host) => host.machineId === scopedHostId)
	);
}
