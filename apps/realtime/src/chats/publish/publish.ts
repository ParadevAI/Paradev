import {
	chatsChannelGroupId,
	chatsUserChannel,
	isChatsChannel,
} from "@superset/shared/chats-realtime";

/** How a channel handles an event: `transient` is only broadcast, `fromGroup` is a group's event on a user channel. */
export interface ChatsEventKind {
	transient: boolean;
	fromGroup: boolean;
}

interface ChatsPublish {
	channel: string;
	/** The user channels a group's event also goes to. */
	userChannels: string[];
	/** The event's JSON text. */
	data: string;
	transient: boolean;
}

interface Channel {
	publish(channel: string, data: string, kind: ChatsEventKind): unknown;
}

/** The API's publish request, or null when it is malformed. */
export function parseChatsPublish(body: unknown): ChatsPublish | null {
	const {
		channel,
		userIds = [],
		data,
		ephemeral,
	} = (body ?? {}) as Record<string, unknown>;
	if (
		typeof channel !== "string" ||
		!isChatsChannel(channel) ||
		data === undefined ||
		!Array.isArray(userIds)
	) {
		return null;
	}
	const userChannels = [...new Set(userIds.map(chatsUserChannel))];
	if (!userChannels.every(isChatsChannel)) return null;
	if (userChannels.length > 0 && !chatsChannelGroupId(channel)) return null;
	return {
		channel,
		userChannels,
		data: JSON.stringify(data),
		transient: ephemeral === true,
	};
}

/**
 * Publishes to the named channel and each user channel, in parallel. Each is
 * tried twice on its own, and only a publish that reached none of them throws:
 * the API then repeats the request, which stores the event again everywhere.
 */
export async function publishToChannels(
	{ channel, userChannels, data, transient }: ChatsPublish,
	channelStub: (channel: string) => Channel,
): Promise<void> {
	const send = async (name: string) => {
		const attempt = async () =>
			channelStub(name).publish(name, data, {
				transient,
				fromGroup: name !== channel,
			});
		await attempt().catch(attempt);
	};
	const names = [channel, ...userChannels];
	const results = await Promise.allSettled(names.map(send));
	const failed = results.filter((result) => result.status === "rejected");
	if (failed.length === names.length) throw failed[0]?.reason;
	if (failed.length > 0) {
		console.warn(
			`[chats] publish failed for ${failed.length} of ${names.length} channels`,
		);
	}
}
