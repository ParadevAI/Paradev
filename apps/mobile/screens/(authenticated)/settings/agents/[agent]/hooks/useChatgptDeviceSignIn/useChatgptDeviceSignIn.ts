import { useLingui } from "@lingui/react/macro";
import { TRPCClientError } from "@trpc/client";
import { useEffect, useRef, useState } from "react";
import { errorCopy, isTransportError } from "@/lib/errors";
import { apiClient } from "@/lib/trpc/client";
import { waitForApproval } from "./utils/waitForApproval";

const CODE_LIFETIME_MS = 15 * 60 * 1000;

/** Our server or OpenAI was out of reach for one check; the code is still good. */
function isMissedCheck(error: unknown): boolean {
	return (
		isTransportError(error) ||
		(error instanceof TRPCClientError && error.data?.code === "BAD_GATEWAY")
	);
}

export interface DeviceCode {
	userCode: string;
	verificationUrl: string;
}

/** Codex's ChatGPT sign-in: the person approves a code, and the API stores the session. */
export function useChatgptDeviceSignIn({
	onConnected,
}: {
	onConnected: () => void;
}) {
	const { t } = useLingui();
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
				await apiClient.agentCredential.startChatgptSignIn.mutate();
			if (signal.aborted) return;
			setCode({ userCode, verificationUrl });
			setStarting(false);
			const outcome = await waitForApproval({
				poll: () =>
					apiClient.agentCredential.pollChatgptSignIn.mutate({ handle }),
				isRetryable: isMissedCheck,
				intervalMs: intervalSeconds * 1000,
				lifetimeMs: CODE_LIFETIME_MS,
				signal,
			});
			if (outcome === "connected") {
				onConnected();
				return;
			}
			setCode(null);
			setFailure(t({ message: "The code expired. Start again." }));
		} catch (cause) {
			if (signal.aborted) return;
			setCode(null);
			setStarting(false);
			setFailure(errorCopy(cause));
		}
	};

	return { code, starting, failure, start, cancel };
}
