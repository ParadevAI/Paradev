import { FEATURE_FLAGS } from "@superset/shared/constants";

type ReadFlagPayload = (
	flag: string,
	distinctId: string,
	groups: undefined,
	options: { personProperties: { email: string } },
) => Promise<unknown>;

export async function loadTriggerFlagPayload({
	getSession,
	readFlagPayload,
}: {
	getSession: () => Promise<{ user: { id: string; email: string } }>;
	readFlagPayload: ReadFlagPayload;
}): Promise<unknown> {
	const { user } = await getSession();
	try {
		return await readFlagPayload(
			FEATURE_FLAGS.AUTOMATION_EVENT_TRIGGERS,
			user.id,
			undefined,
			{ personProperties: { email: user.email } },
		);
	} catch (error) {
		console.error(
			"[integrations] Failed to load the automation-event-triggers flag",
			error,
		);
		return undefined;
	}
}
