import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { CHATGPT_DEVICE_CODE_LIFETIME_MS } from "@superset/shared/agent-credentials";
import { useCallback, useEffect, useRef, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";

interface ChatgptDeviceCode {
	id: string;
	userCode: string;
	verificationUrl: string;
	intervalSeconds: number;
	expiresAt: number;
}

/**
 * Codex's device-code sign-in: OpenAI shows the person a page to approve the
 * code on, and the router saves the account once they have.
 */
export function useChatgptDeviceSignIn({
	hostUrl,
	enabled,
	onConnected,
}: {
	hostUrl: string | null;
	enabled: boolean;
	onConnected: () => void;
}) {
	const { t } = useLingui();
	const [attempt, setAttempt] = useState(0);
	const [code, setCode] = useState<ChatgptDeviceCode | null>(null);
	const [failure, setFailure] = useState<string | null>(null);
	const latest = useRef({ onConnected, t });
	latest.current = { onConnected, t };

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt asks for a new code
	useEffect(() => {
		setCode(null);
		setFailure(null);
		if (!enabled || !hostUrl) return;
		let stopped = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const client = getHostServiceClientByUrl(hostUrl).agentRouter;
		const fail = (error: unknown) => {
			if (!stopped) setFailure(errorMessage(error));
		};
		const poll = (device: ChatgptDeviceCode) => {
			timer = setTimeout(async () => {
				if (Date.now() > device.expiresAt) {
					setFailure(
						latest.current.t({ message: "The code expired. Start again." }),
					);
					return;
				}
				try {
					const { status } = await client.pollChatgptSignIn.mutate({
						id: device.id,
					});
					if (stopped) return;
					if (status === "done") latest.current.onConnected();
					else poll(device);
				} catch (error) {
					fail(error);
				}
			}, device.intervalSeconds * 1000);
		};
		client.startChatgptSignIn.mutate().then((started) => {
			if (stopped) return;
			const device = {
				...started,
				expiresAt: Date.now() + CHATGPT_DEVICE_CODE_LIFETIME_MS,
			};
			setCode(device);
			poll(device);
		}, fail);
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	}, [enabled, hostUrl, attempt]);

	const restart = useCallback(() => setAttempt((current) => current + 1), []);
	return { code, failure, restart };
}
