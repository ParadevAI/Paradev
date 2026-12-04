import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useCallback, useRef } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { type EnvironmentProject, projectToLink } from "./utils/projectToLink";

export interface PickedRepository {
	id: string;
	name: string;
	fullName: string;
}

/** Makes a personal cloud environment from picked repositories, the primary first. */
export function useCreateEnvironment({
	organizationId,
	project,
	enabled,
}: {
	organizationId: string;
	/** Linked to the new environment when it opens on the project's repository. */
	project?: EnvironmentProject | null;
	enabled: boolean;
}) {
	const utils = cloudTrpc.useUtils();
	const usage = cloudTrpc.billing.environmentUsage.useQuery(undefined, {
		enabled,
	});
	const mutation = cloudTrpc.environment.create.useMutation();
	const mutateAsync = mutation.mutateAsync;
	const inFlightRef = useRef(false);

	const reachedLimit =
		usage.data?.limit != null && usage.data.used >= usage.data.limit
			? usage.data.limit
			: null;

	const create = useCallback(
		async (
			repositories: ReadonlyArray<PickedRepository>,
			primaryId = repositories[0]?.id,
		) => {
			const primary = repositories.find(
				(repository) => repository.id === primaryId,
			);
			if (!primary || inFlightRef.current) return null;
			inFlightRef.current = true;
			const projectId = projectToLink(project, primary.fullName);
			try {
				const environment = await mutateAsync({
					organizationId,
					name: primary.name,
					repositoryIds: [
						primary.id,
						...repositories
							.filter((repository) => repository.id !== primary.id)
							.map((repository) => repository.id),
					],
					primaryRepositoryId: primary.id,
					scope: "personal",
					...(projectId ? { projectId } : {}),
				});
				void utils.environment.list.invalidate();
				void utils.billing.environmentUsage.invalidate();
				return environment;
			} catch (error) {
				toast.error(errorMessage(error));
				return null;
			} finally {
				inFlightRef.current = false;
			}
		},
		[mutateAsync, organizationId, project, utils],
	);

	return { create, isCreating: mutation.isPending, reachedLimit };
}
