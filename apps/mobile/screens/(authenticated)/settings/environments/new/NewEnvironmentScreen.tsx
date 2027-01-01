import { useSession } from "@/lib/auth/client";
import { NewEnvironmentFlow } from "./components/NewEnvironmentFlow";

export function NewEnvironmentScreen() {
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId;
	return organizationId ? (
		<NewEnvironmentFlow key={organizationId} organizationId={organizationId} />
	) : null;
}
