import type { AnyOperation } from "../operation";
import { AGENTS_OPERATIONS } from "./agents";
import { AUTOMATIONS_OPERATIONS } from "./automations";
import { ENVIRONMENTS_OPERATIONS } from "./environments";
import { FEEDBACK_OPERATIONS } from "./feedback";
import { HOSTS_OPERATIONS } from "./hosts";
import { ORGANIZATION_OPERATIONS } from "./organization";
import { PAGES_OPERATIONS } from "./pages";
import { PLUGINS_OPERATIONS } from "./plugins";
import { PROJECTS_OPERATIONS } from "./projects";
import { SESSIONS_OPERATIONS } from "./sessions";
import { TASKS_OPERATIONS } from "./tasks";
import { TERMINALS_OPERATIONS } from "./terminals";
import { TRIGGERS_OPERATIONS } from "./triggers";
import { WORKSPACES_OPERATIONS } from "./workspaces";

export const OPERATIONS: readonly AnyOperation[] = [
	...AGENTS_OPERATIONS,
	...SESSIONS_OPERATIONS,
	...TERMINALS_OPERATIONS,
	...WORKSPACES_OPERATIONS,
	...ENVIRONMENTS_OPERATIONS,
	...PAGES_OPERATIONS,
	...PLUGINS_OPERATIONS,
	...AUTOMATIONS_OPERATIONS,
	...TASKS_OPERATIONS,
	...TRIGGERS_OPERATIONS,
	...PROJECTS_OPERATIONS,
	...HOSTS_OPERATIONS,
	...ORGANIZATION_OPERATIONS,
	...FEEDBACK_OPERATIONS,
];
