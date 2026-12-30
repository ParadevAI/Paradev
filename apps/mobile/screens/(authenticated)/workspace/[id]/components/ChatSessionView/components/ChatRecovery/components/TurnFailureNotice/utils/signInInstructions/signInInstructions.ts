import { msg } from "@lingui/core/macro";

const instructions = {
	cloud: {
		ready: msg({
			message:
				"The workspace creator needs to sign in under Settings → Agents on desktop. Then continue here.",
		}),
		pending: msg({
			message:
				"The workspace creator needs to sign in under Settings → Agents on desktop.",
		}),
	},
	local: {
		ready: msg({
			message: "Sign in to the agent in a terminal, then continue.",
		}),
		pending: msg({ message: "Sign in to the agent in a terminal." }),
	},
};

const pendingWork = msg({
	message:
		"You can resume when background tasks finish and the message queue is empty.",
});

export function signInInstructions(cloud: boolean, canContinue: boolean) {
	const copy = cloud ? instructions.cloud : instructions.local;
	return canContinue ? [copy.ready] : [copy.pending, pendingWork];
}
