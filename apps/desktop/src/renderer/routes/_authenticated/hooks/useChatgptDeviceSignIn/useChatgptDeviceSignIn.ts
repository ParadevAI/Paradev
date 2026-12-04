import { useLingui } from "@lingui/react/macro";
import { useCallback, useEffect, useRef, useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

const DEVICE_CODE_LIFETIME_MS = 15 * 60 * 1000;

export interface ChatgptDeviceCode {
	handle: string;
	userCode: string;
	verificationUrl: string;
	intervalSeconds: number;
	expiresAt: number;
}

/**
 * Codex's device-code sign-in for cloud workspaces: OpenAI shows the person a
 * page to approve the code on, and the API collects the session once they have.
 */
export function useChatgptDeviceSignIn({
	enabled = true,
	onConnected,
}: {
	enabled?: boolean;
	onConnected: (accountLabel: string | null) => void;
}) {
	const { t } = useLingui();
	const [code, setCode] = useState<ChatgptDeviceCode | null>(null);
	const [failure, setFailure] = useState<string | null>(null);
	const start = cloudTrpc.agentCredential.startChatgptSignIn.useMutation();
	const poll = cloudTrpc.agentCredential.pollChatgptSignIn.useMutation();
	const startMutate = start.mutateAsync;
	const pollMutate = poll.mutateAsync;
	const onConnectedRef = useRef(onConnected);
	onConnectedRef.current = onConnected;

	const restart = useCallback(async () => {
		setFailure(null);
		setCode(null);
		try {
			const next = await startMutate();
			setCode({ ...next, expiresAt: Date.now() + DEVICE_CODE_LIFETIME_MS });
		} catch (error) {
			setFailure(error instanceof Error ? error.message : String(error));
		}
	}, [startMutate]);

	useEffect(() => {
		if (!enabled) {
			setCode(null);
			setFailure(null);
			return;
		}
		void restart();
	}, [enabled, restart]);

	useEffect(() => {
		if (!code) return;
		let cancelled = false;
		let timer: ReturnType<typeof setTimeout>;
		const check = async () => {
			if (Date.now() > code.expiresAt) {
				setFailure(t({ message: "The code expired. Start again." }));
				return;
			}
			try {
				const result = await pollMutate({ handle: code.handle });
				if (cancelled) return;
				if (result.status === "connected") {
					onConnectedRef.current(result.accountLabel);
					return;
				}
				timer = setTimeout(check, code.intervalSeconds * 1000);
			} catch (error) {
				if (!cancelled) {
					setFailure(error instanceof Error ? error.message : String(error));
				}
			}
		};
		timer = setTimeout(check, code.intervalSeconds * 1000);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [code, pollMutate, t]);

	return { code, failure, restart, isStarting: start.isPending };
}
