import { ApiError } from "@superset/chats-sync";

const BAD_REQUEST = 400;
const NOT_FOUND = 404;

/** Whether no such thread is there for this person: it was deleted, they may not see it, or its id is not one. */
export const isThreadGone = (error: unknown) =>
	error instanceof ApiError &&
	(error.status === NOT_FOUND || error.status === BAD_REQUEST);
