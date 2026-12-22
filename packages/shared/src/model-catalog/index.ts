export type ModelMetadata = {
	provider: string;
	family?: string;
	toolCall?: boolean;
	reasoning?: boolean;
	inputModalities?: string[];
	outputModalities?: string[];
	contextWindow?: number;
	outputLimit?: number;
	status?: string;
};

export type CatalogEffort = {
	id: string;
	label: string;
	/** The model id a launch at this level runs, when each level is its own model. */
	model?: string;
};

export const MODEL_TRAITS = ["fast", "thinking"] as const;
export type ModelTrait = (typeof MODEL_TRAITS)[number];
export type ModelTraits = Partial<Record<ModelTrait, boolean>>;

/** Sibling models that differ only in traits the agent bakes into the model id. */
export type CatalogVariant = {
	base: string;
	label: string;
} & Record<ModelTrait, boolean>;

export type CatalogModel = {
	id: string;
	label: string;
	description?: string;
	group?: string;
	metadata?: ModelMetadata;
	/** Effort levels the agent reported for this model. Absent means unknown. */
	efforts?: CatalogEffort[];
	variant?: CatalogVariant;
};

export type AgentModelCatalog = {
	models: CatalogModel[];
	/** "reported" when the agent listed these itself; "unknown" for the bundled list. */
	availability: "reported" | "unknown";
	/** The listed model the agent runs with no pick, when its runtime says. */
	defaultModel?: { id: string; label: string };
	/** @deprecated Always unset. Kept in the output for released clients. */
	defaultEffort?: { id: string; label: string };
	/** @deprecated Always unset. Kept in the output for released clients. */
	defaultEfforts?: CatalogEffort[];
};

export type ModelFilters = {
	query?: string;
	providers?: readonly string[];
	hiddenIds?: readonly string[];
	requireTools?: boolean;
	requireTextOutput?: boolean;
	includeDeprecated?: boolean;
	selectedId?: string;
};

export function filterModelCatalog(
	models: readonly CatalogModel[],
	filters: ModelFilters = {},
): CatalogModel[] {
	const query = filters.query?.trim().toLowerCase();
	return models.filter((model) => {
		const metadata = model.metadata;
		if (model.id !== filters.selectedId) {
			if (filters.hiddenIds?.includes(model.id)) return false;
			if (
				filters.providers?.length &&
				(!metadata || !filters.providers.includes(metadata.provider))
			)
				return false;
			if (filters.requireTools && metadata?.toolCall === false) return false;
			if (
				filters.requireTextOutput &&
				metadata?.outputModalities &&
				!metadata.outputModalities.includes("text")
			)
				return false;
			if (
				filters.includeDeprecated === false &&
				metadata?.status === "deprecated"
			)
				return false;
		}
		return (
			!query ||
			`${model.id} ${model.label} ${metadata?.provider ?? ""}`
				.toLowerCase()
				.includes(query)
		);
	});
}

export function uniqueModels(models: readonly CatalogModel[]): CatalogModel[] {
	const seen = new Set<string>();
	return models.filter((model) => {
		if (
			!model.id ||
			Array.from(model.id).some(
				(char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
			) ||
			seen.has(model.id)
		)
			return false;
		seen.add(model.id);
		return true;
	});
}

type VariantModel = { id: string; label: string; variant?: CatalogVariant };

function siblingsOf<T extends VariantModel>(
	models: readonly T[],
	model: T,
): T[] {
	const base = model.variant?.base;
	if (base === undefined) return [model];
	return models.filter((entry) => entry.variant?.base === base);
}

/** One entry per base model: the sibling without traits when there is one. */
export function collapseModelVariants<T extends VariantModel>(
	models: readonly T[],
): T[] {
	const seen = new Set<string>();
	return models.flatMap((model) => {
		const variant = model.variant;
		if (!variant) return [model];
		if (seen.has(variant.base)) return [];
		seen.add(variant.base);
		const traitsOn = (entry: T) =>
			MODEL_TRAITS.filter((trait) => entry.variant?.[trait]).length;
		const plain = siblingsOf(models, model).reduce((best, entry) =>
			traitsOn(entry) < traitsOn(best) ? entry : best,
		);
		return [{ ...plain, label: variant.label }];
	});
}

export function collapsedModelId(
	models: readonly VariantModel[],
	id: string,
): string {
	const base = models.find((model) => model.id === id)?.variant?.base;
	if (base === undefined) return id;
	return (
		collapseModelVariants(models).find((model) => model.variant?.base === base)
			?.id ?? id
	);
}

export function modelTraitToggles(
	models: readonly VariantModel[],
	id: string,
): ModelTraits {
	const variant = models.find((entry) => entry.id === id)?.variant;
	if (!variant) return {};
	const toggles: ModelTraits = {};
	for (const trait of MODEL_TRAITS) {
		if (pickModelVariant(models, id, { [trait]: !variant[trait] }) !== id)
			toggles[trait] = variant[trait];
	}
	return toggles;
}

/**
 * The sibling of `id` that has every `wanted` trait and is closest to `prefer`.
 * It can turn other traits off to reach a listed combination, but never turns
 * one on that was not asked for; with no such sibling it keeps `id`.
 */
export function pickModelVariant(
	models: readonly VariantModel[],
	id: string,
	wanted: ModelTraits,
	prefer: ModelTraits = {},
): string {
	const model = models.find((entry) => entry.id === id);
	const variant = model?.variant;
	if (!model || !variant) return id;
	const target = (trait: ModelTrait) =>
		wanted[trait] ?? prefer[trait] ?? variant[trait];
	const allowed = siblingsOf(models, model).filter((entry) =>
		MODEL_TRAITS.every((trait) => {
			const on = entry.variant?.[trait] ?? false;
			return wanted[trait] !== undefined
				? on === wanted[trait]
				: !on || target(trait);
		}),
	);
	const score = (entry: VariantModel) =>
		MODEL_TRAITS.filter(
			(trait) => (entry.variant?.[trait] ?? false) === target(trait),
		).length;
	let best: VariantModel | undefined;
	for (const entry of allowed) {
		if (!best || score(entry) > score(best)) best = entry;
	}
	return best?.id ?? id;
}

export function modelTraitsOf(
	models: readonly VariantModel[],
	id: string,
): ModelTraits {
	const variant = models.find((model) => model.id === id)?.variant;
	if (!variant) return {};
	return Object.fromEntries(
		MODEL_TRAITS.map((trait) => [trait, variant[trait]]),
	) as ModelTraits;
}
