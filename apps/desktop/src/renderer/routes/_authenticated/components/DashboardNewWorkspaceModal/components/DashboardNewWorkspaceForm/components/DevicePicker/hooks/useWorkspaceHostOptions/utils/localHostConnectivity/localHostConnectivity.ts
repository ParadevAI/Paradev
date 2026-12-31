export function localHostConnectivity(args: {
	hosts: { organizationId: string; machineId: string; isOnline: boolean }[];
	settled: boolean;
	organizationId: string | null;
	machineId: string | null;
}): boolean | null {
	if (!args.organizationId || !args.machineId) return null;
	const local = args.hosts.find(
		(host) =>
			host.organizationId === args.organizationId &&
			host.machineId === args.machineId,
	);
	if (local) return local.isOnline;
	return args.settled ? false : null;
}
