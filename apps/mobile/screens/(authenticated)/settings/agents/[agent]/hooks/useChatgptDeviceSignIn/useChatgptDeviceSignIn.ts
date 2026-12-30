import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { CHATGPT_DEVICE_CODE_LIFETIME_MS } from "@superset/shared/agent-credentials";
import { waitForApproval } from "@superset/shared/wait-for-approval";
import { useEffect, useRef, useState } from "react";

export interface DeviceCode {
	userCode: string;
	verificationUrl: string;
}

/** Codex's ChatGPT sign-in: the person approves a code, and the API stores the session. */
export function useChatgptDeviceSignIn({
	requestCode,
	isApproved,
	isAlreadySaved,
	isMissedCheck,
	describeError,
	onConnected,
}: {
	requestCode: () => Promise<
		DeviceCode & { handle: string; intervalSeconds: number }
	>;
	isApproved: (handle: string) => Promise<boolean>;
	/** The API answers an approval once, so a missed check can be the one that saved it. */
	isAlreadySaved: () => Promise<boolean>;
	/** The check did not reach the provider; the code is still good. */
	isMissedCheck: (error: unknown) => boolean;
	describeError: (error: unknown) => string;
	onConnected: () => Promise<void>;
}) {
	const [code, setCode] = useState<DeviceCode | null>(null);
	const [starting, setStarting] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const attempt = useRef<AbortController | null>(null);
	useEffect(() => () => attempt.current?.abort(), []);

	const cancel = () => {
		attempt.current?.abort();
		setCode(null);
		setStarting(false);
		setFailure(null);
	};

	const start = async () => {
		cancel();
		const controller = new AbortController();
		attempt.current = controller;
		const { signal } = controller;
		setStarting(true);
		try {
			const { handle, intervalSeconds, userCode, verificationUrl } =
				await requestCode();
			if (signal.aborted) return;
			setCode({ userCode, verificationUrl });
			setStarting(false);
			let missed = false;
			const outcome = await waitForApproval({
				isApproved: async () =>
					(missed && (await isAlreadySaved())) || isApproved(handle),
				isRetryable: (error) => {
					missed ||= isMissedCheck(error);
					return isMissedCheck(error);
				},
				intervalMs: intervalSeconds * 1000,
				lifetimeMs: CHATGPT_DEVICE_CODE_LIFETIME_MS,
				signal,
			});
			if (outcome === "approved") {
				await onConnected();
				if (!signal.aborted) setCode(null);
				return;
			}
			setCode(null);
			setFailure(i18n._(msg({ message: "The code expired. Start again." })));
		} catch (cause) {
			if (signal.aborted) return;
			setCode(null);
			setStarting(false);
			setFailure(describeError(cause));
		}
	};

	return { code, starting, failure, start, cancel };
}
