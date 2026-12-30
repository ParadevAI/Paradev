import type { AnyOperation } from "../../operation";
import { sessionsClose } from "./close";
import { sessionsCreate } from "./create";
import { sessionsImport } from "./import";
import { sessionsList } from "./list";
import { sessionsMove } from "./move";
import { sessionsRead } from "./read";
import { sessionsResume } from "./resume";
import { sessionsSearch } from "./search";
import { sessionsSend } from "./send";

export const SESSIONS_OPERATIONS: AnyOperation[] = [
	sessionsCreate,
	sessionsImport,
	sessionsList,
	sessionsRead,
	sessionsSend,
	sessionsResume,
	sessionsMove,
	sessionsClose,
	sessionsSearch,
];
