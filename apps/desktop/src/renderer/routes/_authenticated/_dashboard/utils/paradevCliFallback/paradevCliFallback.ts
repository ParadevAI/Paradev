import { msg } from "@lingui/core/macro";

// Production builds strip `message` from Lingui descriptors, so English prompts
// need the plain string. Keep both texts identical.
export const PARADEV_CLI_FALLBACK =
	"If `paradev` is not found, run the same command with `superset` instead: it is the same CLI under its former name.";

export const PARADEV_CLI_FALLBACK_MESSAGE = msg({
	message:
		"If `paradev` is not found, run the same command with `superset` instead: it is the same CLI under its former name.",
});
