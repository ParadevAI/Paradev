import { pageStorageScopeValues } from "@superset/shared/page-storage";
import { pageFields } from "@superset/trpc/page-schema";
import { z } from "zod";
import type { ApiClient } from "../../context";

export const optionalish = <T extends z.ZodType>(schema: T) =>
	schema.nullish().transform((value) => value ?? undefined);

export const pageRefFields = {
	id: optionalish(pageFields.id).describe("Page UUID."),
	slug: optionalish(pageFields.slug).describe(
		"Page slug, the last path segment of its public URL.",
	),
};

export const storageScopeInput = optionalish(
	z.enum(pageStorageScopeValues),
).describe(
	"slot (default): one value per person, everyone reads all. private: only you read it. shared: one value for everyone, last writer wins.",
);

export type PageRef = { id?: string; slug?: string };

export async function resolvePageId(
	api: ApiClient,
	ref: PageRef,
): Promise<string> {
	if (ref.id) return ref.id;
	return (await api.page.get.query({ slug: ref.slug as string })).id;
}
