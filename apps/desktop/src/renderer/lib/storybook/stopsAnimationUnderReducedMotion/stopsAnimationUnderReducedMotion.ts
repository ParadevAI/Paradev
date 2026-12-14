function reducedMotionStopsAnimation(rule: CSSMediaRule): boolean {
	return (
		rule.conditionText.includes("prefers-reduced-motion: reduce") &&
		Array.from(rule.cssRules).some(
			(inner) =>
				!(inner instanceof CSSStyleRule) &&
				"style" in inner &&
				(inner.style as CSSStyleDeclaration).animationName === "none",
		)
	);
}

function matches(rules: CSSRuleList, element: Element): boolean {
	return Array.from(rules).some((rule) => {
		if (rule instanceof CSSStyleRule) {
			return (
				element.matches(rule.selectorText) &&
				Array.from(rule.cssRules).some(
					(inner) =>
						inner instanceof CSSMediaRule && reducedMotionStopsAnimation(inner),
				)
			);
		}
		if (
			rule instanceof CSSMediaRule &&
			rule.conditionText.includes("prefers-reduced-motion: reduce") &&
			Array.from(rule.cssRules).some(
				(inner) =>
					inner instanceof CSSStyleRule &&
					element.matches(inner.selectorText) &&
					inner.style.animationName === "none",
			)
		) {
			return true;
		}
		return "cssRules" in rule && matches(rule.cssRules as CSSRuleList, element);
	});
}

export function stopsAnimationUnderReducedMotion(element: Element): boolean {
	return Array.from(document.styleSheets).some((sheet) => {
		try {
			return matches(sheet.cssRules, element);
		} catch {
			return false;
		}
	});
}
