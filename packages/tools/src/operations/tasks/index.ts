import type { AnyOperation } from "../../operation";
import { tasksCreate } from "./create";
import { tasksDelete } from "./delete";
import { tasksGet } from "./get";
import { tasksList } from "./list";
import { tasksStatusesList } from "./statuses-list";
import { tasksUpdate } from "./update";

export const TASKS_OPERATIONS: AnyOperation[] = [
	tasksList,
	tasksGet,
	tasksCreate,
	tasksUpdate,
	tasksDelete,
	tasksStatusesList,
];
