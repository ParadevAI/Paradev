import { authClient } from "../client";
import type { SessionFetch, SessionHeaders } from "./sessionTransport.types";

export const sessionHeaders: SessionHeaders = async () => {
	const cookie = await authClient.getCookie();
	const headers: Record<string, string> = {};
	if (cookie) headers.Cookie = cookie;
	return headers;
};

export const sessionFetch: SessionFetch = (input, init) => fetch(input, init);
