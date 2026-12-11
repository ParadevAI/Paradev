import { buildHostRoutingKey } from "@superset/shared/host-routing";

type ReadPresence = (
	routingKeys: string[],
) => Promise<Record<string, { online: boolean }> | null>;

/** `online` is null when the caller asked for rows only and reads presence from the relay itself. */
export async function withPresence<
	Row extends { organizationId: string; machineId: string },
>(
	rows: Row[],
	readPresence: ReadPresence | null,
): Promise<Array<Row & { online: boolean | null }>> {
	if (!readPresence) return rows.map((row) => ({ ...row, online: null }));
	const keyOf = (row: Row) =>
		buildHostRoutingKey(row.organizationId, row.machineId);
	const presence = await readPresence(rows.map(keyOf));
	return rows.map((row) => ({
		...row,
		online: presence?.[keyOf(row)]?.online ?? false,
	}));
}
