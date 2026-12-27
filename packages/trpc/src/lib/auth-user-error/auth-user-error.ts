import { TRPCError } from "@trpc/server";
import { isAPIError } from "better-auth/api";
import { userError } from "../../i18n-error";

// A better-auth 401 refuses a caller the API already signed in, so it is not an
// expired session. Clients read UNAUTHORIZED as "sign in again".
const TRPC_CODE_BY_STATUS: Record<number, TRPCError["code"]> = {
	400: "BAD_REQUEST",
	401: "FORBIDDEN",
	403: "FORBIDDEN",
	404: "NOT_FOUND",
	409: "CONFLICT",
	412: "PRECONDITION_FAILED",
	413: "PAYLOAD_TOO_LARGE",
	422: "UNPROCESSABLE_CONTENT",
	429: "TOO_MANY_REQUESTS",
};

const I18N_KEY_BY_AUTH_CODE: Record<string, string> = {
	ORGANIZATION_ALREADY_EXISTS: "serverError.organization.alreadyExists",
	YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER:
		"serverError.organization.onlyOwnerCannotLeave",
	MUST_BELONG_TO_A_TEAM: "serverError.team.mustBelongToATeam",
};

function i18nFromBody(
	body: Record<string, unknown> | undefined,
): { i18nKey: string; params?: Record<string, string | number> } | null {
	const data = body?.data as
		| { i18nKey?: unknown; i18nParams?: unknown }
		| undefined;
	if (typeof data?.i18nKey !== "string") return null;
	const params = data.i18nParams;
	return {
		i18nKey: data.i18nKey,
		params:
			params && typeof params === "object"
				? (params as Record<string, string | number>)
				: undefined,
	};
}

export function toAuthUserError(error: unknown): unknown {
	if (!isAPIError(error) || error.statusCode < 400 || error.statusCode >= 500) {
		return error;
	}
	const code = TRPC_CODE_BY_STATUS[error.statusCode] ?? "BAD_REQUEST";
	const mapped = I18N_KEY_BY_AUTH_CODE[String(error.body?.code ?? "")];
	const i18n = mapped ? { i18nKey: mapped } : i18nFromBody(error.body);
	if (i18n) return userError({ code, message: error.message, ...i18n });
	return new TRPCError({ code, message: error.message, cause: error });
}

export async function withAuthUserErrors<T>(call: Promise<T>): Promise<T> {
	try {
		return await call;
	} catch (error) {
		throw toAuthUserError(error);
	}
}
