import { useCloudWorkspacesEnabled } from "@/hooks/useCloudWorkspacesEnabled";

export function useCloudScopeEnabled(): boolean {
	return useCloudWorkspacesEnabled();
}
