import type { AnyOperation } from "../../operation";
import { triggerEventsList } from "./events";
import { triggersList } from "./list";

export const TRIGGERS_OPERATIONS: AnyOperation[] = [
	triggersList,
	triggerEventsList,
];
