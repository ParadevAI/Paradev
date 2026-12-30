import type { AnyOperation } from "../../operation";
import { sessionsClose } from "./close";
import { sessionsCreate } from "./create";
import { sessionsImport } from "./import";
import { sessionsList } from "./list";
import { sessionsRead } from "./read";
import { sessionsRespond } from "./respond";
import { sessionsResume } from "./resume";
import { sessionsSearch } from "./search";
import { sessionsSend } from "./send";
import { sessionsSetMode } from "./set-mode";

export const SESSIONS_OPERATIONS: AnyOperation[] = [
	sessionsCreate,
	sessionsImport,
	sessionsList,
	sessionsRead,
	sessionsSend,
	sessionsRespond,
	sessionsResume,
	sessionsClose,
	sessionsSearch,
	sessionsSetMode,
];
