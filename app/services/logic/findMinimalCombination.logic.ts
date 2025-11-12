// services/logic/findMinimalCombination.logic.ts

/**
 * Minimal combination: try to use exact matches
 */
export function findMinimalCombination(
  requiredQuantity: number,
  sortedVariants: any[]
): any[] | null {
  // Try single variant exact match
  for (const variant of sortedVariants) {
    if (variant.variantSize === requiredQuantity && variant.inventory > 0) {
      return [{
        variantId: variant.variantId,
        variantTitle: variant.title,
        quantity: 1,
        variantSize: variant.variantSize,
        totalQuantity: variant.variantSize,
      }];
    }
  }

  // Try multiple units of same size
  for (const variant of sortedVariants) {
    if (requiredQuantity % variant.variantSize === 0) {
      const unitsNeeded = requiredQuantity / variant.variantSize;
      if (unitsNeeded <= variant.inventory) {
        return [{
          variantId: variant.variantId,
          variantTitle: variant.title,
          quantity: unitsNeeded,
          variantSize: variant.variantSize,
          totalQuantity: requiredQuantity,
        }];
      }
    }
  }

  return null;
}