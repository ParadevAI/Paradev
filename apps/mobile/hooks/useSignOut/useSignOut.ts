import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { signOut } from "@/lib/auth/client";
import { pushDevice } from "@/lib/push";
import { signOutOfAccount } from "./signOutOfAccount";

export function useSignOut() {
	const router = useRouter();
	const queryClient = useQueryClient();
	const [isSigningOut, setIsSigningOut] = useState(false);

	const handleSignOut = useCallback(async () => {
		setIsSigningOut(true);
		try {
			await pushDevice.signOut();
			await signOutOfAccount(queryClient, signOut);
			router.replace("/(auth)/sign-in");
		} catch (error) {
			console.error("[auth/signOut] Failed to sign out:", error);
		} finally {
			setIsSigningOut(false);
		}
	}, [router, queryClient]);

	return { signOut: handleSignOut, isSigningOut };
}
