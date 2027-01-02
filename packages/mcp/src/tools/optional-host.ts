import { type AnyOperation, ToolError } from "@superset/tools";
import { hostsList } from "@superset/tools/operations/hosts/list";

/** Lets a tool that lists what is on one machine run without a `hostId`. */
export function withOptionalHost(operation: AnyOperation): AnyOperation {
	return {
		...operation,
		input: operation.input.safeExtend({
			hostId: operation.input.shape.hostId
				.optional()
				.describe(
					"Host machineId to query (see `hosts_list`). Required only when the user has several machines.",
				),
		}),
		async run(input, ctx) {
			if (input.hostId) return operation.run(input, ctx);
			const hosts = await hostsList.run({}, ctx);
			const [host] = hosts;
			if (!host) {
				return {
					note: "The user has no machine connected to Paradev, so there is nothing to list. The Paradev desktop app connects one. Cloud workspaces work without a machine.",
					result: [],
				};
			}
			if (hosts.length > 1) {
				throw new ToolError(
					"The user has several machines",
					`Pass hostId with one of: ${hosts.map(({ id, name }) => `${id} (${name})`).join(", ")}`,
				);
			}
			return operation.run({ ...input, hostId: host.id }, ctx);
		},
	};
}
