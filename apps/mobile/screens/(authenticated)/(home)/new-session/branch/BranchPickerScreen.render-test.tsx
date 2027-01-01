import { afterAll, afterEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const picked: Array<string | null> = [];
const preferences = {
	baseBranch: "feat/login",
	setBaseBranch: (branch: string | null) => picked.push(branch),
};
mockNative({
	"@/components/ui/button": {
		Button: (props: { children: React.ReactNode }) => (
			<button type="button">{props.children}</button>
		),
	},
	"@/components/ui/input": { Input: () => null },
	"@/components/ui/spinner": { Spinner: () => null },
	"@/hooks/useOrgHosts": { useOrgHosts: () => ({ query: {} }) },
	"@/hooks/useTheme": { useTheme: () => ({}) },
	"@/lib/auth/client": {
		useSession: () => ({
			data: { session: { activeOrganizationId: "org" } },
		}),
	},
	"@/lib/host-service/client": {
		getHostServiceClientByUrl: () => null,
		hostServiceUrl: () => null,
	},
	"@/lib/posthog": { posthog: { capture: () => {} } },
	"@/lib/trpc/client": {
		apiClient: {
			cloudWorkspace: {
				listBranches: {
					query: async ({ checkAccess }: { checkAccess?: boolean }) => {
						if (checkAccess) throw new Error("GitHub gives no token");
						return { defaultBranch: "main", items: [] };
					},
				},
			},
		},
	},
	"@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore":
		{
			useNewSessionPreferencesStore: (
				select: (state: typeof preferences) => unknown,
			) => select(preferences),
		},
	"@expo/vector-icons/Ionicons": { default: () => null },
	"expo-router": {
		useLocalSearchParams: () => ({
			repositoryId: "repo",
			defaultBranch: "main",
		}),
		useRouter: () => ({ back: () => {} }),
	},
	"react-native-safe-area-context": {
		useSafeAreaInsets: () => ({ bottom: 0 }),
	},
});
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { BranchPickerScreen } = await import("./BranchPickerScreen");

afterEach(cleanup);

test("branches that GitHub refuses show a failure at once and leave the default to pick", async () => {
	const view = render(
		<QueryClientProvider client={new QueryClient()}>
			<BranchPickerScreen />
		</QueryClientProvider>,
	);
	await view.findByText("Could not load branches");
	fireEvent.click(view.getByText("main"));
	expect(picked).toEqual([null]);
});
