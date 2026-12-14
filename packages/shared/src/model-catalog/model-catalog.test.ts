import { describe, expect, test } from "bun:test";
import {
	type CatalogModel,
	collapsedModelId,
	collapseModelVariants,
	filterModelCatalog,
	findModelLevel,
	modelTraitsOf,
	modelTraitToggles,
	pickModelVariant,
	runtimeDefaultOption,
	uniqueModels,
} from "./index";

const models: CatalogModel[] = [
	{
		id: "provider/text",
		label: "Text",
		metadata: { provider: "provider", toolCall: true },
	},
	{
		id: "provider/image",
		label: "Image",
		metadata: { provider: "provider", toolCall: false },
	},
	{ id: "private/custom", label: "Custom" },
];
test("capability filters retain models with unknown metadata", () => {
	expect(
		filterModelCatalog(models, { requireTools: true }).map((model) => model.id),
	).toEqual(["provider/text", "private/custom"]);
});
test("visibility and provider filters preserve the selected model", () => {
	expect(
		filterModelCatalog(models, {
			providers: ["provider"],
			hiddenIds: ["provider/text"],
			selectedId: "private/custom",
		}).map((model) => model.id),
	).toEqual(["provider/image", "private/custom"]);
});
test("search matches exact IDs and labels without merging provider identities", () => {
	expect(
		filterModelCatalog(models, { query: "PRIVATE/" }).map((model) => model.id),
	).toEqual(["private/custom"]);
	expect(
		uniqueModels([
			{ id: "a/model", label: "Model" },
			{ id: "b/model", label: "Model" },
			{ id: "a/model", label: "Duplicate" },
		]),
	).toHaveLength(2);
});
test("unusable model IDs are excluded", () => {
	expect(
		uniqueModels([
			{ id: "", label: "Empty" },
			{ id: "bad\nmodel", label: "Control" },
		]),
	).toEqual([]);
});

test("coding pickers exclude known non-text models but keep an existing selection", () => {
	const image = {
		id: "image",
		label: "Image",
		metadata: { provider: "a", outputModalities: ["image"] },
	};
	expect(filterModelCatalog([image], { requireTextOutput: true })).toEqual([]);
	expect(
		filterModelCatalog([image], {
			requireTextOutput: true,
			selectedId: "image",
		}),
	).toEqual([image]);
	expect(
		filterModelCatalog([image], { query: "other", selectedId: "image" }),
	).toEqual([]);
});

test("the runtime default names the model it resolves to", () => {
	const models = [
		{ id: "default", label: "Default (recommended)", description: "Opus" },
		{ id: "sonnet", label: "Sonnet" },
	];
	expect(runtimeDefaultOption(models, "default")).toEqual({
		id: "default",
		label: "Opus",
	});
	expect(runtimeDefaultOption(models, "sonnet")).toEqual({
		id: "sonnet",
		label: "Sonnet",
	});
	expect(
		runtimeDefaultOption([{ id: "default", label: "Default" }], "default"),
	).toBeUndefined();
	expect(runtimeDefaultOption(models, undefined)).toBeUndefined();
});

test("a per-level id resolves to its family and level", () => {
	const models: CatalogModel[] = [
		{ id: "auto", label: "Auto" },
		{
			id: "gpt-5.5-medium",
			label: "GPT-5.5",
			efforts: [
				{ id: "medium", label: "Medium", model: "gpt-5.5-medium" },
				{ id: "xhigh", label: "xHigh", model: "gpt-5.5-extra-high" },
			],
		},
	];
	expect(findModelLevel(models, "gpt-5.5-extra-high")).toEqual({
		model: models[1] as CatalogModel,
		effort: { id: "xhigh", label: "xHigh", model: "gpt-5.5-extra-high" },
	});
	expect(findModelLevel(models, "gpt-5.5-medium")).toBeUndefined();
	expect(findModelLevel(models, "auto")).toBeUndefined();
});

describe("model variants", () => {
	const variant = (fast: boolean, thinking: boolean) => ({
		base: "opus",
		label: "Opus",
		fast,
		thinking,
	});
	const variants = [
		{ id: "auto", label: "Auto" },
		{ id: "opus-fast", label: "Opus Fast", variant: variant(true, false) },
		{ id: "opus", label: "Opus", variant: variant(false, false) },
		{
			id: "opus-thinking",
			label: "Opus Thinking",
			variant: variant(false, true),
		},
	];

	test("collapse to one entry per base, the plain sibling first", () => {
		expect(collapseModelVariants(variants).map((model) => model.id)).toEqual([
			"auto",
			"opus",
		]);
		expect(collapsedModelId(variants, "opus-thinking")).toBe("opus");
		expect(collapsedModelId(variants, "auto")).toBe("auto");
	});

	test("offer only the traits the siblings differ in", () => {
		expect(modelTraitToggles(variants, "opus-fast")).toEqual({
			fast: true,
			thinking: false,
		});
		expect(modelTraitToggles(variants, "auto")).toEqual({});
	});

	test("a toggle takes the sibling with that trait and never turns on another", () => {
		expect(pickModelVariant(variants, "opus", { fast: true })).toBe(
			"opus-fast",
		);
		expect(pickModelVariant(variants, "opus-fast", { thinking: true })).toBe(
			"opus-thinking",
		);
		const onlyTraits = variants.filter((model) => model.id !== "opus");
		expect(pickModelVariant(onlyTraits, "opus-fast", { fast: false })).toBe(
			"opus-fast",
		);
		expect(pickModelVariant(variants, "auto", { fast: true })).toBe("auto");
	});

	test("another model keeps the traits it has, whatever was picked before", () => {
		const plain = { base: "sonnet", label: "Sonnet", fast: false };
		const models = [
			...variants,
			{ id: "sonnet", label: "Sonnet", variant: { ...plain, thinking: false } },
			{
				id: "sonnet-thinking",
				label: "Sonnet Thinking",
				variant: { ...plain, thinking: true },
			},
		];
		expect(
			pickModelVariant(models, "sonnet", {}, { fast: true, thinking: true }),
		).toBe("sonnet-thinking");
		const onlyTraits = models.filter((model) => model.id !== "opus");
		const row = collapsedModelId(onlyTraits, "opus-thinking");
		expect(
			pickModelVariant(onlyTraits, row, {}, modelTraitsOf(models, "sonnet")),
		).toBe(pickModelVariant(onlyTraits, row, {}));
	});

	test("an always-thinking model collapses to its sibling without Fast", () => {
		const thinking = {
			base: "sonnet",
			label: "Sonnet Thinking",
			thinking: true,
		};
		const models = [
			{ id: "sonnet-tf", label: "", variant: { ...thinking, fast: true } },
			{ id: "sonnet-t", label: "", variant: { ...thinking, fast: false } },
		];
		expect(collapsedModelId(models, "sonnet-tf")).toBe("sonnet-t");
	});

	test("a toggle that cannot reach a listed model is not offered", () => {
		const plain = { base: "gpt", label: "GPT" };
		const models = [
			{
				id: "gpt",
				label: "",
				variant: { ...plain, fast: false, thinking: false },
			},
			{
				id: "gpt-tf",
				label: "",
				variant: { ...plain, fast: true, thinking: true },
			},
		];
		expect(modelTraitToggles(models, "gpt")).toEqual({});
		expect(modelTraitToggles(models, "gpt-tf")).toEqual({
			fast: true,
			thinking: true,
		});
	});
});
