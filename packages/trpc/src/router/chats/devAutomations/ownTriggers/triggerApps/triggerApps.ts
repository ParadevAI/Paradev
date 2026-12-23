import type { TriggerApps } from "@superset/dev-runtime/triggers";
import type { BoxClaims } from "../../../turns/box-auth";
import { listenerOf } from "../../utils/lentAccount";
import { needsOwner } from "../../utils/needsAccount";
import { triggerAccounts } from "../../utils/triggerAccounts";
import {
	TRIGGER_APPS,
	type TriggerAppSpec,
} from "../../utils/triggerCatalogue";
import { readingDev, withAccount } from "../utils/actingDev";

/** What the Dev's triggers can listen to: the accounts it has, and each app's events. */
export async function triggerApps(claims: BoxClaims): Promise<TriggerApps> {
	const dev = await withAccount(await readingDev(claims), claims);
	const accounts = await triggerAccounts(dev.organizationId);
	const usable = Object.entries(TRIGGER_APPS)
		.filter(
			([app]) =>
				dev.ownerUserId !== null || needsOwner(app, dev.lenders) === null,
		)
		.map(([app, spec]) => ({
			app,
			spec,
			accounts:
				app === "schedule" ? null : accounts.of(app, listenerOf(app, dev)),
		}));
	return {
		apps: usable
			.filter((entry) => entry.accounts?.length !== 0)
			.map(({ app, spec, accounts }) => ({
				app,
				name: spec.name,
				accounts,
				events: sameFields(spec),
			})),
		notConnected: usable
			.filter((entry) => entry.accounts?.length === 0)
			.map((entry) => entry.spec.name),
	};
}

/** An app's events, the ones with the same fields together. */
function sameFields({ events }: TriggerAppSpec) {
	const groups = new Map<
		string,
		{ events: string[]; config: string[]; needs: string[] }
	>();
	for (const [event, { config, needs = [] }] of Object.entries(events)) {
		const key = [...config, "", ...needs].join();
		const group = groups.get(key) ?? { events: [], config, needs };
		if (event) group.events.push(event);
		groups.set(key, group);
	}
	return [...groups.values()];
}
