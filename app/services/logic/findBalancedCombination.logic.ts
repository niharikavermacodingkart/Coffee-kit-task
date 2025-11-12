// services/logic/findBalancedCombination.logic.ts

/**
 * Balanced combination: try different size combinations
 */
export function findBalancedCombination(
  requiredQuantity: number,
  sortedVariants: any[]
): any[] | null {
  // For 2kg (2000g), try combinations like 1kg*2 or 1kg+500g*2
  const combinations: any[][] = [];

  // Try all possible combinations (limit to avoid performance issues)
  const tryVariantCombinations = (
    remaining: number,
    variants: any[],
    current: any[] = [],
    startIndex: number = 0
  ): void => {
    if (remaining === 0) {
      combinations.push([...current]);
      return;
    }
    if (remaining < 0 || combinations.length > 20) return; // Limit combinations

    for (let i = startIndex; i < variants.length; i++) {
      const variant = variants[i];
      if (variant.inventory > 0) {
        const maxUnits = Math.min(
          variant.inventory,
          Math.ceil(remaining / variant.variantSize)
        );
        
        for (let units = 1; units <= maxUnits; units++) {
          const totalQuantity = units * variant.variantSize;
          if (totalQuantity <= remaining + variant.variantSize) { // Allow slight overage
            current.push({
              variantId: variant.variantId,
              variantTitle: variant.title,
              quantity: units,
              variantSize: variant.variantSize,
              totalQuantity: totalQuantity,
            });
            
            tryVariantCombinations(remaining - totalQuantity, variants, current, i + 1);
            current.pop();
          }
        }
      }
    }
  };

  tryVariantCombinations(requiredQuantity, sortedVariants);

  // Find best from generated combinations
  if (combinations.length > 0) {
    return combinations.reduce((best, current) => {
      const currentTotal = current.reduce((sum, c) => sum + c.totalQuantity, 0);
      const bestTotal = best.reduce((sum, c) => sum + c.totalQuantity, 0);
      
      if (Math.abs(currentTotal - requiredQuantity) < Math.abs(bestTotal - requiredQuantity)) {
        return current;
      }
      return best;
    });
  }

  return null;
}