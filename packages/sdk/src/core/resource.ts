// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

import type { Paradev } from "../client";

export abstract class APIResource {
	protected _client: Paradev;

	constructor(client: Paradev) {
		this._client = client;
	}
}
