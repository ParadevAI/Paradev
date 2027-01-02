import {
	type ErrorBoundaryProps,
	Stack,
	useLocalSearchParams,
	usePathname,
	useRouter,
} from "expo-router";
import { useEffect, useState } from "react";
import { RenderErrorFallback } from "@/components/RenderErrorFallback";
import { useReportRenderError } from "@/hooks/useReportRenderError";

export function ScreenErrorFallback({ error, retry }: ErrorBoundaryProps) {
	useReportRenderError(error);
	const router = useRouter();
	const isHome = usePathname() === "/";

	// The workspace drawer changes the params of the open screen in place.
	const params = JSON.stringify(useLocalSearchParams());
	const [failedParams] = useState(params);
	useEffect(() => {
		if (params !== failedParams) void retry();
	}, [params, failedParams, retry]);

	return (
		<>
			{/* Options outlive the screen that set them, so a hidden Back stays hidden. */}
			<Stack.Screen
				options={{ headerBackVisible: undefined, gestureEnabled: undefined }}
			/>
			<RenderErrorFallback
				onRetry={retry}
				onGoHome={
					isHome ? undefined : () => router.dismissTo("/(authenticated)/(home)")
				}
			/>
		</>
	);
}
