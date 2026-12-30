import type { TriggerConfigValue } from "@superset/dev-runtime/triggers";
import { routineProblem } from "@superset/shared/agent-routines";
import type { DraftTrigger } from "@superset/shared/automation-triggers";
import {
	type TriggerOption,
	triggerOptionSources,
} from "../../../../../integration/trigger-options";
import { parseDevTrigger } from "../../../utils/devTrigger";
import { accountsFor, listenerOf } from "../../../utils/lentAccount";
import { needsAccount, needsOwner } from "../../../utils/needsAccount";
import { isPersonalApp, triggerAccounts } from "../../../utils/triggerAccounts";
import {
	isTriggerApp,
	TRIGGER_APPS,
	type TriggerAppSpec,
} from "../../../utils/triggerCatalogue";
import { triggerConfig } from "../../../utils/triggerConfig";
import { NAMED_FIELDS } from "../../../utils/triggerLabels";
import type { ActingDev } from "../actingDev";
import { ID_MIN } from "../ownScope";
import { invalid, refused } from "../refusals";

type Config = Record<string, TriggerConfigValue>;
type Source = { trigger: DraftTrigger; labels: Record<string, string> };

const SCHEDULE_PROBLEMS = {
	nothing_to_do: "It never runs",
	invalid_schedule: "Its rrule or timezone is not valid",
	too_frequent:
		"It runs more than once an hour: make it run at most once an hour",
	in_the_past: "It never runs again",
} as const;

function appSpec(app: string, dev: ActingDev): TriggerAppSpec {
	if (app === "webhook")
		throw invalid(
			"A webhook trigger needs a secret, which only a person can set up",
		);
	if (!isTriggerApp(app))
		throw invalid(
			`No app "${app}". The apps: ${Object.keys(TRIGGER_APPS).join(", ")}`,
		);
	const lacksOwner =
		dev.ownerUserId === null ? needsOwner(app, dev.lenders) : null;
	if (lacksOwner) throw invalid(lacksOwner);
	return TRIGGER_APPS[app];
}

function eventOf(spec: TriggerAppSpec, given: string | undefined): string {
	const slugs = Object.keys(spec.events);
	const [only = "", ...others] = slugs;
	if (!given && others.length === 0) return only;
	if (given !== undefined && slugs.includes(given)) return given;
	if (only === "") throw invalid("A schedule has no event: leave it out");
	throw invalid(
		`${given ? `${spec.name} has no event "${given}"` : "Say which event"}. ${spec.name} has: ${slugs.join(", ")}`,
	);
}

/** The account a new trigger is pinned to: null when the person has only one, so it still works after they reconnect it. One that a member lends the Dev is always named. */
async function accountFor(
	app: string,
	spec: TriggerAppSpec,
	given: string | undefined,
	dev: ActingDev,
): Promise<string | null> {
	if (app === "schedule") {
		if (given) throw invalid("A schedule has no account: leave it out");
		return null;
	}
	const accounts = accountsFor(
		app,
		dev,
		await triggerAccounts(dev.organizationId),
	);
	if (accounts.length === 0)
		throw refused(
			409,
			"not_connected",
			`${spec.name} is not connected: ask a person to connect it on this chat's Plugins page`,
		);
	const all = accounts
		.map(({ id, label }) => `${label} (${id.slice(0, ID_MIN)})`)
		.join(", ");
	if (!given) {
		if (app === "github") return null;
		if (accounts.length === 1)
			return dev.lenders.has(app) && isPersonalApp(app)
				? (accounts[0]?.id ?? null)
				: null;
		throw invalid(
			`${spec.name} has more than one account. Say which with account: ${all}`,
		);
	}
	const wanted = given.toLowerCase();
	const matches = accounts.filter(
		({ id, label }) =>
			label.toLowerCase() === wanted ||
			(wanted.length >= ID_MIN && id.startsWith(wanted)),
	);
	const [one, ...others] = matches;
	if (!one) throw invalid(`${spec.name} has no account "${given}": ${all}`);
	if (others.length)
		throw invalid(
			`More than one ${spec.name} account is "${given}": give the id. ${all}`,
		);
	return app === "github" ? null : one.id;
}

/** The app's lists as the account sees them, each loaded once. */
function optionLists(
	app: string,
	{ organizationId, userId }: { organizationId: string; userId: string },
	connectionId: string | null,
) {
	const group = NAMED_FIELDS[app as keyof typeof NAMED_FIELDS]?.group ?? "";
	const lists = new Map<string, Promise<TriggerOption[]>>();
	return (key: string) => {
		const loading =
			lists.get(key) ??
			(
				triggerOptionSources[group]?.[key]?.({
					organizationId,
					userId,
					...(connectionId ? { connectionId } : {}),
				}) ?? Promise.resolve([])
			).catch((error: unknown) => {
				console.error(`[chats] trigger options ${group}.${key} failed:`, error);
				return [];
			});
		lists.set(key, loading);
		return loading;
	};
}

async function checkedTrigger(
	{ app, spec, event }: { app: string; spec: TriggerAppSpec; event: string },
	given: Config,
	connectionId: string | null,
	dev: ActingDev,
	accountUserId: string,
): Promise<Source> {
	const now = new Date();
	const { config: named, labels } = await triggerConfig(
		{ app, spec, event },
		given,
		optionLists(
			app,
			{ organizationId: dev.organizationId, userId: accountUserId },
			connectionId,
		),
	);
	const config = parseDevTrigger(
		{ kind: app, ...(event ? { event } : {}), ...named },
		now,
	);
	const lacksAccount =
		dev.ownerUserId === null ? needsAccount([config], dev.lenders) : null;
	if (lacksAccount) throw invalid(lacksAccount);
	if (config.kind === "schedule") {
		const problem = routineProblem({ schedule: config, triggers: [] }, now);
		if (problem) throw invalid(SCHEDULE_PROBLEMS[problem]);
	}
	return { trigger: { config, connectionId }, labels };
}

/** A new trigger's source, checked, with the names of its ids. */
export async function newSource(
	dev: ActingDev,
	given: { app: string; event?: string; account?: string; config: Config },
): Promise<Source> {
	const spec = appSpec(given.app, dev);
	const event = eventOf(spec, given.event);
	const connectionId = await accountFor(given.app, spec, given.account, dev);
	return checkedTrigger(
		{ app: given.app, spec, event },
		given.config,
		connectionId,
		dev,
		listenerOf(given.app, dev),
	);
}

/** A stored source with a new config: its app, event and account stay. `accountUserId`: whose account it listens on. */
export async function changedSource(
	dev: ActingDev,
	stored: {
		id: string;
		kind: string;
		config: object;
		connectionId: string | null;
	},
	given: Config,
	accountUserId: string,
): Promise<Source> {
	const event = "event" in stored.config ? String(stored.config.event) : "";
	const { trigger, labels } = await checkedTrigger(
		{ app: stored.kind, spec: appSpec(stored.kind, dev), event },
		given,
		stored.connectionId,
		dev,
		accountUserId,
	);
	return { trigger: { ...trigger, id: stored.id }, labels };
}
