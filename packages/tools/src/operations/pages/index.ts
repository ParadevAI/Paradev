import type { AnyOperation } from "../../operation";
import { pagesArchive } from "./archive";
import { pagesCommentsList } from "./comments-list";
import { pagesCommentsReply } from "./comments-reply";
import { pagesCommentsResolve } from "./comments-resolve";
import { pagesDelete } from "./delete";
import { pagesDuplicate } from "./duplicate";
import { pagesGet } from "./get";
import { pagesList } from "./list";
import { pagesPublish } from "./publish";
import { pagesPull } from "./pull";
import { pagesStorage } from "./storage";
import { pagesStorageRemove } from "./storage-remove";
import { pagesStorageSet } from "./storage-set";
import { pagesUnarchive } from "./unarchive";
import { pagesVersions } from "./versions";
import { pagesWatchList } from "./watch-list";
import { pagesWatchStop } from "./watch-stop";

export const PAGES_OPERATIONS: AnyOperation[] = [
	pagesList,
	pagesGet,
	pagesVersions,
	pagesPull,
	pagesStorage,
	pagesStorageSet,
	pagesStorageRemove,
	pagesPublish,
	pagesArchive,
	pagesUnarchive,
	pagesDelete,
	pagesDuplicate,
	pagesCommentsList,
	pagesCommentsReply,
	pagesCommentsResolve,
	pagesWatchList,
	pagesWatchStop,
];
