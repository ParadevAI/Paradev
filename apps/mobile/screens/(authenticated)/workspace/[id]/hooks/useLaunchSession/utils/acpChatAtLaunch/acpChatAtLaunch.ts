/** The saved chat setting when this device has one; otherwise wait for it. */
export function acpChatAtLaunch(
	known: { experimentalChat: boolean } | undefined,
	resolve: () => Promise<boolean>,
): boolean | Promise<boolean> {
	return known ? known.experimentalChat : resolve();
}
