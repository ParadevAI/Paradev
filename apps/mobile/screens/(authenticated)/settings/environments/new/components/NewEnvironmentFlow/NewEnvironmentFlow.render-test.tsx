import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { MAX_ENVIRONMENT_REPOSITORIES } from "@superset/shared/cloud-environments";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { alerts, mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const repository = (name: string) => ({
	id: name,
	installationId: "i1",
	fullName: `acme/${name}`,
	owner: "acme",
	name,
	defaultBranch: "main",
});
const installation = {
	id: "i1",
	suspended: false,
	lastSyncedAt: new Date(1) as Date | null,
	createdAt: new Date(0),
};
const answer = async (): Promise<void> => {};
const refuse = async () => {
	throw new Error("Internal server error");
};

const phone = {
	focused: true,
	role: "owner",
	installations: [installation],
	repositories: [repository("web"), repository("api")],
	readGithub: answer,
	sync: answer,
	create: async (_input: object): Promise<object> => ({ id: "e1" }),
};
const events: string[] = [];
const created: object[] = [];

mockNative({
	"@expo/vector-icons/Ionicons": { default: () => null },
	"expo-router": {
		useFocusEffect: (effect: () => void) =>
			useEffect(() => {
				if (phone.focused) effect();
			}),
		useLocalSearchParams: () => ({}),
		useNavigation: () => ({ isFocused: () => phone.focused }),
		useRouter: () => ({ back: () => events.push("back") }),
	},
	"react-native-safe-area-context": {
		useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
	},
	"@/lib/env": {
		env: {
			EXPO_PUBLIC_API_URL: "http://api.test",
			EXPO_PUBLIC_WEB_URL: "http://web.test",
		},
	},
	"@/lib/auth/client": {
		authClient: {},
		useSession: () => ({ data: { session: { role: phone.role } } }),
	},
	"@/lib/open-url": { openUrl: async () => {} },
	"@/lib/action-sheet": { showActionSheet: () => {} },
	"@/lib/trpc/client": {
		apiClient: {
			billing: {
				environmentUsage: {
					query: async () => ({ used: created.length, limit: 1 }),
				},
			},
			environment: {
				create: {
					mutate: async (input: object) => {
						created.push(input);
						return phone.create(input);
					},
				},
			},
			integration: {
				syncAllowed: { query: async () => true },
				github: {
					listInstallations: {
						query: async () => {
							await phone.readGithub();
							return phone.installations;
						},
					},
					triggerSync: { mutate: async () => phone.sync() },
					listRepositories: { query: async () => phone.repositories },
				},
			},
		},
	},
	"@/screens/(authenticated)/(home)/home/components/NewChatWidget/hooks/useNewChatTargets":
		{ CLOUD_TARGET_ID: "cloud" },
	"@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore":
		{ useNewSessionPreferencesStore: () => () => {} },
	"@/screens/(authenticated)/settings/environments/new/components/NewEnvironmentFlow/hooks/useStartSetupAgent":
		{
			useStartSetupAgent: () => async (_: object, on: { show: string }) => {
				events.push(`agent ${on.show}`);
			},
		},
});
const { act, cleanup, fireEvent, render, screen } = await import(
	"@testing-library/react"
);
const { NewEnvironmentFlow } = await import("./NewEnvironmentFlow");

const flow = () => (
	<QueryClientProvider client={client}>
		<NewEnvironmentFlow organizationId="o1" />
	</QueryClientProvider>
);
let client = new QueryClient();
const open = () => {
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return render(flow());
};
const tap = async (name: string) => {
	const button = await screen.findByRole("button", { name });
	await act(async () => {
		fireEvent.click(button);
	});
};

beforeEach(() => {
	alerts.length = 0;
	events.length = 0;
	created.length = 0;
	phone.focused = true;
	phone.role = "owner";
	phone.installations = [installation];
	phone.repositories = [repository("web"), repository("api")];
	phone.readGithub = answer;
	phone.sync = answer;
	phone.create = async () => ({ id: "e1" });
});
afterEach(cleanup);

test("saving names the environment after the first pick, closes, and does not flash the limit it reached", async () => {
	open();
	await tap("acme/api");
	await tap("acme/web");
	await tap("Save without setup");
	expect(created).toMatchObject([
		{
			name: "api",
			primaryRepositoryId: "api",
			repositoryIds: ["api", "web"],
			scope: "personal",
		},
	]);
	expect(events).toEqual(["back"]);
	expect(screen.queryByText("Environment limit reached")).toBeNull();
});

test("a second tap while it saves makes no second environment", async () => {
	open();
	await tap("acme/web");
	const save = screen.getByRole("button", { name: "Save without setup" });
	await act(async () => {
		fireEvent.click(save);
		fireEvent.click(save);
	});
	expect(created).toHaveLength(1);
});

test("a refused create says why and keeps the picks", async () => {
	phone.create = async () => {
		throw new Error("Primary repository is not included");
	};
	open();
	await tap("acme/web");
	await tap("Set up with agent");
	expect(alerts).toEqual([
		["Could not create environment", "Primary repository is not included"],
	]);
	expect(events).toEqual([]);
	expect(
		screen.getByRole("button", { name: "Set up with agent" }),
	).toHaveProperty("disabled", false);
});

test("the setup agent opens in place of this screen", async () => {
	open();
	await tap("acme/web");
	await tap("Set up with agent");
	expect(events).toEqual(["agent replace"]);
});

test("behind another screen it leaves that one alone, and closes once it is back", async () => {
	const view = open();
	await tap("acme/web");
	phone.focused = false;
	await tap("Set up with agent");
	expect(events).toEqual(["agent background"]);
	phone.focused = true;
	view.rerender(flow());
	expect(events).toEqual(["agent background", "back"]);
});

test("more repositories than an environment holds cannot be saved", async () => {
	const names = Array.from(
		{ length: MAX_ENVIRONMENT_REPOSITORIES + 1 },
		(_, index) => `service-${index}`,
	);
	phone.repositories = names.map(repository);
	open();
	for (const name of names) await tap(`acme/${name}`);
	const save = screen.getByRole("button", { name: "Save without setup" });
	expect(save).toHaveProperty("disabled", true);
	await tap("acme/service-0");
	expect(save).toHaveProperty("disabled", false);
});

test("only an owner or admin is offered the install", async () => {
	phone.installations = [];
	open();
	expect(await screen.findByText("Install GitHub App")).toBeTruthy();
	cleanup();
	phone.role = "member";
	open();
	expect(await screen.findByText("Check again")).toBeTruthy();
	expect(screen.queryByText("Install GitHub App")).toBeNull();
});

test("a sync that fails says so at once, and only one that finished says there are no repositories", async () => {
	const failure = "Could not load repositories from GitHub.";
	const none = "The Paradev GitHub app cannot see any repositories yet.";
	phone.installations = [
		{ ...installation, lastSyncedAt: null, createdAt: new Date() },
	];
	phone.repositories = [];
	phone.sync = refuse;
	open();
	await tap("Refresh repositories");
	expect(await screen.findByText(failure)).toBeTruthy();
	expect(screen.queryByText(none)).toBeNull();

	phone.sync = async () => {
		phone.installations = [installation];
	};
	await tap("Try again");
	expect(await screen.findByText(none)).toBeTruthy();
	expect(screen.queryByText(failure)).toBeNull();
});

test("a check for the install that fails does not ask to install again", async () => {
	phone.installations = [];
	open();
	await screen.findByText("Install GitHub App");
	phone.readGithub = refuse;
	await tap("Check again");
	expect(await screen.findByText("Could not load repositories.")).toBeTruthy();
	expect(screen.queryByText("Install GitHub App")).toBeNull();
});
