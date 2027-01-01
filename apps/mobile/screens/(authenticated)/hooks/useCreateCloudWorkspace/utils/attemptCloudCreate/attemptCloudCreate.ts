export type CloudCreateIds = Record<"id" | "sessionId" | "terminalId", string>;

export async function attemptCloudCreate<
	Launch extends { sessionId: string; terminalId: string; prompt: string },
	Opened,
>(args: {
	prompt: string;
	reuse: { id: string; launch: Launch } | undefined;
	newId: () => string;
	open: (ids: CloudCreateIds) => Opened;
	create: (ids: CloudCreateIds) => Promise<unknown>;
	recordedPrompt: (id: string) => Promise<string | null | undefined>;
}) {
	const { reuse } = args;
	const ids = reuse
		? {
				id: reuse.id,
				sessionId: reuse.launch.sessionId,
				terminalId: reuse.launch.terminalId,
			}
		: { id: args.newId(), sessionId: args.newId(), terminalId: args.newId() };
	const opened = args.open(ids);
	try {
		await args.create(ids);
		return { ids, opened, outcome: "created" as const };
	} catch (error) {
		const recorded = await args.recordedPrompt(ids.id).catch(() => undefined);
		if (recorded === undefined)
			return { ids, opened, outcome: "failed" as const, error };
		if (!reuse || recorded === args.prompt)
			return { ids, opened, outcome: "created" as const };
		return {
			ids,
			opened,
			outcome: "edited" as const,
			launch: { ...reuse.launch, prompt: recorded ?? "" },
		};
	}
}

export function afterFailedCreate(on: {
	here: boolean;
	chat: boolean;
	refused: boolean;
	resent: boolean;
	/** The app wrote the prompt, so Home does not get it. */
	isAppPrompt?: boolean;
}) {
	const stay = on.here && on.chat && !on.refused;
	return {
		stay,
		leave: !stay && on.here,
		textToHome: !stay && on.resent && !on.isAppPrompt,
	};
}
