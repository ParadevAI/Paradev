import type { ErrorBoundaryProps } from "expo-router";
import { RenderErrorFallback } from "@/components/RenderErrorFallback";
import { useReportRenderError } from "@/hooks/useReportRenderError";

export function RootErrorFallback({ error, retry }: ErrorBoundaryProps) {
	useReportRenderError(error);
	return <RenderErrorFallback onRetry={retry} />;
}
