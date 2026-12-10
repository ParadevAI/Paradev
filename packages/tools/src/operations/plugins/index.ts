import type { AnyOperation } from "../../operation";
import { pluginsRequestConnection } from "./request-connection";
import { pluginsSearch } from "./search";

export const PLUGINS_OPERATIONS: AnyOperation[] = [
	pluginsSearch,
	pluginsRequestConnection,
];
