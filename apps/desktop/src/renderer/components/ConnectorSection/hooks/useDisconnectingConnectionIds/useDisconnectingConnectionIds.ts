import { useMutationState } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

/** Ids of connections whose disconnect the server has not confirmed yet. */
export function useDisconnectingConnectionIds(): string[] {
	return useMutationState({
		filters: {
			mutationKey: getMutationKey(cloudTrpc.connectors.disconnect),
			status: "pending",
		},
		select: (mutation) =>
			(mutation.state.variables as { connectionId: string }).connectionId,
	});
}
