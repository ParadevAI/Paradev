import * as Sentry from "@sentry/react-native";
import { useEffect } from "react";

export function useReportRenderError(error: unknown) {
	useEffect(() => {
		Sentry.captureException(error);
	}, [error]);
}
