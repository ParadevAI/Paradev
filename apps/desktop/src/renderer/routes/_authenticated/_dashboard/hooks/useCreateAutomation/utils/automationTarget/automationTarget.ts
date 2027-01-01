import { CLOUD_HOST_ID } from "@superset/shared/host-routing";

export type AutomationHost = { id: string; environmentId?: string };

/** The target fields of a new automation: another device, the cloud, or this device. */
export function automationTarget({
	host,
	machineId,
	projectId,
}: {
	host: AutomationHost | undefined;
	machineId: string | null | undefined;
	projectId: string | null | undefined;
}) {
	const remote = host && host.id !== machineId ? host : null;
	if (remote?.id === CLOUD_HOST_ID) {
		return {
			isRemote: true,
			targetHostId: CLOUD_HOST_ID,
			environmentId: remote.environmentId ?? null,
		};
	}
	return {
		isRemote: remote !== null,
		targetHostId: remote?.id ?? machineId ?? null,
		v2ProjectId: projectId ?? null,
	};
}
