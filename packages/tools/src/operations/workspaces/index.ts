import type { AnyOperation } from "../../operation";
import { workspacesActivity } from "./activity";
import { workspacesArchive } from "./archive";
import { workspacesCreate } from "./create";
import { workspacesDelete } from "./delete";
import { workspacesDescriptionSet } from "./description-set";
import { workspacesGet } from "./get";
import { workspacesList } from "./list";
import { workspacesMove } from "./move";
import { workspacesMoveStatus } from "./move-status";
import { workspacesOpen } from "./open";
import { workspacesPullRequests } from "./pull-requests";
import { workspacesRestart } from "./restart";
import { workspacesShareAdd } from "./share-add";
import { workspacesShareList } from "./share-list";
import { workspacesShareRemove } from "./share-remove";
import { workspacesSleep } from "./sleep";
import { workspacesUnarchive } from "./unarchive";
import { workspacesUpdate } from "./update";

export const WORKSPACES_OPERATIONS: AnyOperation[] = [
	workspacesList,
	workspacesGet,
	workspacesCreate,
	workspacesUpdate,
	workspacesArchive,
	workspacesDelete,
	workspacesUnarchive,
	workspacesSleep,
	workspacesRestart,
	workspacesMove,
	workspacesMoveStatus,
	workspacesOpen,
	workspacesActivity,
	workspacesPullRequests,
	workspacesDescriptionSet,
	workspacesShareList,
	workspacesShareAdd,
	workspacesShareRemove,
];
