import type { AnyOperation } from "../../operation";
import { environmentsArchive } from "./archive";
import { environmentsBuilds } from "./builds";
import { environmentsConfigGet } from "./config/get";
import { environmentsConfigSet } from "./config/set";
import { environmentsConfigUnset } from "./config/unset";
import { environmentsCreate } from "./create";
import { environmentsList } from "./list";
import { environmentsRebuild } from "./rebuild";
import { environmentsReplace } from "./replace";
import { environmentsRepos } from "./repos";
import { environmentsRestore } from "./restore";
import { environmentsSave } from "./save";
import { environmentsSecretsDelete } from "./secrets/delete";
import { environmentsSecretsList } from "./secrets/list";
import { environmentsSecretsSet } from "./secrets/set";
import { environmentsUpdate } from "./update";

export const ENVIRONMENTS_OPERATIONS: AnyOperation[] = [
	environmentsList,
	environmentsRepos,
	environmentsCreate,
	environmentsUpdate,
	environmentsConfigGet,
	environmentsConfigSet,
	environmentsConfigUnset,
	environmentsBuilds,
	environmentsRebuild,
	environmentsRestore,
	environmentsSave,
	environmentsReplace,
	environmentsArchive,
	environmentsSecretsList,
	environmentsSecretsSet,
	environmentsSecretsDelete,
];
