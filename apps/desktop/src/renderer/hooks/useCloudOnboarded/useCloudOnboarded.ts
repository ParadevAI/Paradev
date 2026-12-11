import { useCallback } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

/**
 * Whether this person finished cloud onboarding. Undefined while the setting
 * loads. A failed load reads as done, so onboarding never blocks a send.
 */
export function useCloudOnboarded({
	enabled = true,
}: {
	enabled?: boolean;
} = {}) {
	const utils = cloudTrpc.useUtils();
	const query = cloudTrpc.userSettings.get.useQuery(undefined, { enabled });
	const update = cloudTrpc.userSettings.update.useMutation({
		onSuccess: (settings) =>
			utils.userSettings.get.setData(undefined, settings),
	});
	const mutate = update.mutate;

	const markOnboarded = useCallback(() => {
		utils.userSettings.get.setData(undefined, (settings) =>
			settings ? { ...settings, cloudOnboarded: true } : settings,
		);
		mutate({ cloudOnboarded: true });
	}, [utils, mutate]);

	const onboarded = query.isError
		? true
		: query.data
			? query.data.cloudOnboarded === true
			: undefined;

	return { onboarded, markOnboarded };
}
