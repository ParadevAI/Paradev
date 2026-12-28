interface SocialSignInResult {
	error: { code?: string; message?: string; statusText?: string } | null;
}

export class SignInError extends Error {
	readonly code?: string;

	constructor(error: NonNullable<SocialSignInResult["error"]>) {
		super(error.message || error.statusText);
		this.code = error.code;
	}
}

/** better-auth reports a failed sign-in in `res.error`; it does not throw. */
export async function signInSocial<TParams>(
	social: (params: TParams) => Promise<SocialSignInResult>,
	params: TParams,
): Promise<void> {
	const res = await social(params);
	if (res.error) throw new SignInError(res.error);
}
