import type { AnyOperation } from "../../operation";
import { projectsCreate } from "./create";
import { projectsList } from "./list";

export const PROJECTS_OPERATIONS: AnyOperation[] = [
	projectsList,
	projectsCreate,
];
