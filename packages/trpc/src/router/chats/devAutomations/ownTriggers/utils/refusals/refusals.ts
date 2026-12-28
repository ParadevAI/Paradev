import { z } from "zod";
import { BoxRequestError } from "../../../../turns/box-auth";

const PAGE_MAX = 200;

export const refused = (status: number, code: string, message: string) =>
	new BoxRequestError(status, code, message);
export const invalid = (message: string) => refused(400, "invalid", message);

export const parse = <T>(schema: z.ZodType<T>, input: unknown): T => {
	const parsed = schema.safeParse(input);
	if (parsed.success) return parsed.data;
	const issue = parsed.error.issues[0];
	const message = issue?.message ?? "Invalid";
	const at = issue?.path.join(".");
	throw invalid(
		at && !message.startsWith(`${at} `) ? `${at}: ${message}` : message,
	);
};

/** `limit` and `offset`, as the CLI and the tool give them. */
export const pageOf = (limit: number) => ({
	limit: z.coerce
		.number({ error: `limit is 1 to ${PAGE_MAX}` })
		.int(`limit is 1 to ${PAGE_MAX}`)
		.min(1, `limit is 1 to ${PAGE_MAX}`)
		.max(PAGE_MAX, `limit is 1 to ${PAGE_MAX}`)
		.default(limit),
	offset: z.coerce
		.number({ error: "offset is 0 or more" })
		.int("offset is 0 or more")
		.min(0, "offset is 0 or more")
		.default(0),
});
