import type { AnyOperation } from "../../operation";
import { terminalsClose } from "./close";
import { terminalsCreate } from "./create";
import { terminalsList } from "./list";
import { terminalsRead } from "./read";
import { terminalsSend } from "./send";
import { terminalsWait } from "./wait";

export const TERMINALS_OPERATIONS: AnyOperation[] = [
	terminalsCreate,
	terminalsList,
	terminalsRead,
	terminalsSend,
	terminalsWait,
	terminalsClose,
];
