export type CloudCreateIds = Record<"id" | "sessionId" | "terminalId", string>;

export async function attemptCloudCreate(args: {
	reuse?: CloudCreateIds;
	newId: () => string;
	open: (ids: CloudCreateIds) => void;
	create: (ids: CloudCreateIds) => Promise<unknown>;
	listed: (id: string) => Promise<boolean>;
}) {
	const ids = args.reuse ?? {
		id: args.newId(),
		sessionId: args.newId(),
		terminalId: args.newId(),
	};
	args.open(ids);
	try {
		await args.create(ids);
		return { ids, outcome: "created" as const, error: undefined };
	} catch (error) {
		const landed = await args.listed(ids.id).catch(() => false);
		return {
			ids,
			outcome: landed ? ("landed" as const) : ("failed" as const),
			error,
		};
	}
}
