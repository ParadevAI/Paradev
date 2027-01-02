import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { CloudSignIn } from "../../types";

const pendingWork = msg({
	message:
		"You can resume when background tasks finish and the message queue is empty.",
});

function signInStep(
	cloud: CloudSignIn | undefined,
	canContinue: boolean,
): MessageDescriptor | null {
	if (!cloud) {
		return canContinue
			? msg({ message: "Sign in to the agent in a terminal, then continue." })
			: msg({ message: "Sign in to the agent in a terminal." });
	}
	if (cloud.by === "unknown") return null;
	if (cloud.by === "creator") {
		const creator = cloud.name;
		if (cloud.inTerminal) {
			if (!creator) {
				return canContinue
					? msg({
							message:
								"The workspace creator needs to sign in from a terminal. Then continue here.",
						})
					: msg({
							message:
								"The workspace creator needs to sign in from a terminal.",
						});
			}
			return canContinue
				? msg({
						message: `${creator} created this workspace and needs to sign in from a terminal. Then continue here.`,
					})
				: msg({
						message: `${creator} created this workspace and needs to sign in from a terminal.`,
					});
		}
		if (!creator) {
			return canContinue
				? msg({
						message:
							"The workspace creator needs to sign in under Settings → Agents. Then continue here.",
					})
				: msg({
						message:
							"The workspace creator needs to sign in under Settings → Agents.",
					});
		}
		return canContinue
			? msg({
					message: `${creator} created this workspace and needs to sign in under Settings → Agents. Then continue here.`,
				})
			: msg({
					message: `${creator} created this workspace and needs to sign in under Settings → Agents.`,
				});
	}
	switch (cloud.state) {
		case "needed":
			return canContinue
				? msg({
						message:
							"This workspace runs on your agent account. Sign in, then continue.",
					})
				: msg({
						message:
							"This workspace runs on your agent account. Sign in again.",
					});
		case "renewed":
			return canContinue
				? msg({ message: "Your sign-in is up to date. Continue to use it." })
				: msg({ message: "Your sign-in is up to date." });
		case "manual":
			return canContinue
				? msg({
						message:
							"Manual mode is on. Sign it in with your script, then continue.",
					})
				: msg({ message: "Manual mode is on. Sign it in with your script." });
		case "unchecked":
			return msg({ message: "Could not load your agent accounts." });
	}
}

export function signInInstructions(
	cloud: CloudSignIn | undefined,
	canContinue: boolean,
): MessageDescriptor[] {
	const step = signInStep(cloud, canContinue);
	return [...(step ? [step] : []), ...(canContinue ? [] : [pendingWork])];
}
