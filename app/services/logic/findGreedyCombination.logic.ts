// services/logic/findGreedyCombination.logic.ts

/**
 * Greedy approach: use largest sizes first
 */
export function findGreedyCombination(
  requiredQuantity: number,
  sortedVariants: any[]
): any[] | null {
  let remaining = requiredQuantity;
  const combination: any[] = [];

  for (const variant of sortedVariants) {
    if (remaining <= 0) break;

    const maxUnits = Math.min(
      variant.inventory,
      Math.floor(remaining / variant.variantSize)
    );

    if (maxUnits > 0) {
      const quantityUsed = maxUnits * variant.variantSize;
      combination.push({
        variantId: variant.variantId,
        variantTitle: variant.title,
        quantity: maxUnits,
        variantSize: variant.variantSize,
        totalQuantity: quantityUsed,
      });
      remaining -= quantityUsed;
    }
  }

  // If still remaining, add one smaller unit to cover it
  if (remaining > 0) {
    for (const variant of sortedVariants) {
      if (variant.inventory > 0 && variant.variantSize >= remaining) {
        combination.push({
          variantId: variant.variantId,
          variantTitle: variant.title,
          quantity: 1,
          variantSize: variant.variantSize,
          totalQuantity: variant.variantSize,
        });
        remaining = 0;
        break;
      }
    }
  }

  return remaining <= 0 ? combination : null;
}