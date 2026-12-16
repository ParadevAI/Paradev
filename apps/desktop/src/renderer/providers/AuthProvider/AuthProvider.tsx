import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { SupersetLogo } from "renderer/components/SupersetLogo";
import {
	authClient,
	confirmRelaySession,
	getAuthToken,
	invalidateRelayJwt,
	refreshJwt,
	setAuthToken,
} from "renderer/lib/auth-client";
import { electronTrpc } from "../../lib/electron-trpc";
import { forgetSignedOutAccount } from "./utils/forgetSignedOutAccount";

const HYDRATION_TIMEOUT_MS = 15_000;

// Better Auth keeps the last user on network errors, even across local sign-out.
function clearCachedUser() {
	const store = authClient.$store.atoms.session;
	if (store) store.set({ ...store.get(), data: null });
}

export function AuthProvider({ children }: { children: ReactNode }) {
	const [isHydrated, setIsHydrated] = useState(false);
	const receivedTokenChange = useRef(false);
	const queryClient = useQueryClient();
	const {
		data: session,
		error,
		isPending,
		isRefetching,
		refetch: refetchSession,
	} = authClient.useSession();

	const { data: storedToken, isSuccess } =
		electronTrpc.auth.getStoredToken.useQuery(undefined, {
			refetchOnWindowFocus: false,
			refetchOnReconnect: false,
		});

	useEffect(() => {
		if (!isSuccess || isHydrated) return;

		let cancelled = false;

		async function hydrate() {
			if (
				!receivedTokenChange.current &&
				storedToken?.token &&
				storedToken.expiresAt
			) {
				const isExpired = new Date(storedToken.expiresAt) < new Date();
				if (!isExpired) {
					setAuthToken(storedToken.token);
					// A hung session fetch must not hold boot on the splash forever —
					// proceed after a bound; the routes show session-pending UI (#5729).
					await Promise.race([
						refetchSession().catch((error) => {
							console.warn(
								"[AuthProvider] session refetch failed during hydration",
								error,
							);
						}),
						new Promise((resolve) =>
							window.setTimeout(resolve, HYDRATION_TIMEOUT_MS),
						),
					]);
				}
			}
			if (!cancelled) {
				setIsHydrated(true);
			}
		}

		hydrate();
		return () => {
			cancelled = true;
		};
	}, [storedToken, isSuccess, isHydrated, refetchSession]);

	electronTrpc.auth.onTokenChanged.useSubscription(undefined, {
		onData: async (data) => {
			receivedTokenChange.current = true;
			if (data?.token && data?.expiresAt) {
				// Swap atomically: a null-token + awaited sign-out gap let a
				// concurrent get-session read "no session" and unmount the whole
				// authenticated tree.
				const changed = getAuthToken() !== data.token;
				setAuthToken(data.token);
				try {
					await refetchSession();
				} catch (err) {
					console.warn(
						"[AuthProvider] session refetch failed after token change",
						err,
					);
				}
				if (
					changed &&
					getAuthToken() === data.token &&
					authClient.$store.atoms.session?.get().error
				) {
					clearCachedUser();
				}
				setIsHydrated(true);
			} else if (data === null) {
				forgetSignedOutAccount(queryClient);
				clearCachedUser();
				try {
					await refetchSession();
				} catch (err) {
					console.warn(
						"[AuthProvider] session refetch failed after token cleared",
						err,
					);
				}
			}
		},
	});

	// A revoked or expired session resolves to null. A failed read can keep a user.
	const sessionEnded =
		!session && !isPending && !isRefetching && (!error || error.status === 401);
	useEffect(() => {
		if (isHydrated && sessionEnded) invalidateRelayJwt();
	}, [isHydrated, sessionEnded]);

	const sessionId = session?.session.id;
	useEffect(() => {
		if (!isHydrated || !sessionId) return;

		confirmRelaySession(sessionId);
		const interval = setInterval(refreshJwt, 50 * 60 * 1000);
		return () => clearInterval(interval);
	}, [isHydrated, sessionId]);

	if (!isHydrated) {
		return (
			<div className="relative flex h-screen w-screen items-center justify-center bg-background">
				<div className="drag absolute inset-x-0 top-0 h-12" />
				<SupersetLogo className="h-8 w-auto" gradient />
			</div>
		);
	}

	return <>{children}</>;
}
