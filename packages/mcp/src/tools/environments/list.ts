import { defineOperation } from "@superset/tools";
import { environmentsList } from "@superset/tools/operations/environments/list";

export const mcpEnvironmentsList = defineOperation({
	...environmentsList,
	description:
		"List the organization's environments: what a cloud workspace starts from (its repositories, variables and a snapshot of a set-up box). Each row has its id, name, region, scope and repositories; environments_config_get returns its config. An environment with no repositories cannot start a workspace.",
	async run(input, ctx) {
		const environments = await environmentsList.run(input, ctx);
		return environments.map(({ config: _config, ...row }) => row);
	},
});
