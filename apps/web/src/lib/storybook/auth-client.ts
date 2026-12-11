import type { authClient as RealAuthClient } from "@superset/auth/client";
import { fn } from "storybook/test";
import { STORY_SESSION } from "./fixtures";
import { useWebStory } from "./story-context";

const answer = () => fn(async () => ({ data: null, error: null }));

function useSession() {
	const { session } = useWebStory();
	return {
		data: session === undefined ? STORY_SESSION : session,
		isPending: false,
		error: null,
		refetch: fn(),
	};
}

const standIn = {
	useSession,
	$fetch: answer(),
	signIn: { email: answer(), social: answer() },
	signUp: { email: answer() },
	signOut: answer(),
	oauth: { consent: answer() },
	oauth2: { consent: answer() },
	organization: {
		setActive: answer(),
		inviteMember: answer(),
		acceptInvitation: answer(),
	},
	subscription: { cancel: answer(), restore: answer(), upgrade: answer() },
};

export const authClient = standIn as unknown as typeof RealAuthClient;
