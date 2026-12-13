import { FEATURE_FLAGS } from "@superset/shared/constants";

export async function isChatHistorySyncEnabled(
	isInFlag: (flag: string) => Promise<boolean>,
): Promise<boolean> {
	const [sync, moves] = await Promise.all([
		isInFlag(FEATURE_FLAGS.CHAT_HISTORY_SYNC),
		isInFlag(FEATURE_FLAGS.WORKSPACE_MOVES),
	]);
	return sync || moves;
}
