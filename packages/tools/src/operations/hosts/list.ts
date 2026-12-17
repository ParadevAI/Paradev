import { z } from "zod";
import { defineOperation } from "../../operation";

export const hostsList = defineOperation({
	name: "hosts_list",
	cli: ["hosts", "list"],
	title: "List hosts",
	description:
		"List the hosts (registered machines) the calling user has access to in the active organization. Use this to find a host's id before creating a workspace or scheduling an automation.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({}),
	async run(_input, ctx) {
		const organizationId = ctx.organizationId;
		if (ctx.hostPresence) {
			const hosts = await ctx.api.host.list.query({
				organizationId,
				presence: false,
			});
			const presence = await ctx.hostPresence(hosts.map((host) => host.id));
			if (presence) {
				return hosts.map((host) => ({
					...host,
					online: presence[host.id] ?? false,
				}));
			}
		}
		const hosts = await ctx.api.host.list.query({ organizationId });
		return hosts.map((host) => ({ ...host, online: host.online ?? false }));
	},
});
