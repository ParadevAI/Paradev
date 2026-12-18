import { z } from "zod";
import { decodeCursor, encodeCursor } from "../../../../lib/cursor";

export interface ListKeyset {
	at: string;
	id: string;
}

const POSTGRES_TIMESTAMPTZ_TEXT =
	/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2}(:\d{2})?)?$/;

const keysetSchema = z.object({
	at: z.string().regex(POSTGRES_TIMESTAMPTZ_TEXT),
	id: z.string().uuid(),
});

export const encodeListCursor = (keyset: ListKeyset) =>
	encodeCursor({ at: keyset.at, id: keyset.id });

export const decodeListCursor = (value: string): ListKeyset | null =>
	decodeCursor(value, keysetSchema);
