// services/logic/findBestCombinationImproved.logic.ts
import { findGreedyCombination } from './findGreedyCombination.logic';
import { findMinimalCombination } from './findMinimalCombination.logic';
import { findBalancedCombination } from './findBalancedCombination.logic';

/**
 * Find best combination with multiple possibilities
 */
export function findBestCombinationImproved(
  requiredQuantity: number,
  availableVariants: any[]
): any[] | null {
  console.log('-------------------- Find Best Combination (Improved) Started ------------------------');
  console.log(`🎯 Required quantity: ${requiredQuantity}g`);
  
  // Sort by largest size first
  const sortedVariants = [...availableVariants].sort((a, b) => b.variantSize - a.variantSize);
  
  console.log('📦 Available variants (sorted by size):');
  sortedVariants.forEach((variant, index) => {
    console.log(`  ${index + 1}. ${variant.title} - ${variant.variantSize}g (Stock: ${variant.inventory})`);
  });

  // Generate all possible combinations
  const allCombinations: any[][] = [];

  // Try greedy approach first (largest first)
  const greedyCombination = findGreedyCombination(requiredQuantity, sortedVariants);
  if (greedyCombination) {
    allCombinations.push(greedyCombination);
  }

  // Try to find combinations with fewer items
  const minimalCombination = findMinimalCombination(requiredQuantity, sortedVariants);
  if (minimalCombination) {
    allCombinations.push(minimalCombination);
  }

  // Try balanced approach
  const balancedCombination = findBalancedCombination(requiredQuantity, sortedVariants);
  if (balancedCombination) {
    allCombinations.push(balancedCombination);
  }

  if (allCombinations.length === 0) {
    console.log(`❌ No valid combination found`);
    return null;
  }

  // Choose best combination (fewest items, closest to requirement)
  const bestCombination = allCombinations.reduce((best, current) => {
    const currentTotal = current.reduce((sum, c) => sum + c.totalQuantity, 0);
    const bestTotal = best.reduce((sum, c) => sum + c.totalQuantity, 0);
    
    // Prefer exact matches
    if (currentTotal === requiredQuantity && bestTotal !== requiredQuantity) return current;
    if (bestTotal === requiredQuantity && currentTotal !== requiredQuantity) return best;
    
    // Then prefer fewer items
    if (current.length < best.length) return current;
    if (best.length < current.length) return best;
    
    // Then prefer smaller overage
    if (currentTotal < bestTotal) return current;
    return best;
  });

  const totalFulfilled = bestCombination.reduce((sum, comp) => sum + comp.totalQuantity, 0);
  console.log(`✅ Best combination found! Total components: ${bestCombination.length}`);
  console.log(`📊 Total fulfilled: ${totalFulfilled}g (Required: ${requiredQuantity}g)`);
  
  bestCombination.forEach((comp, index) => {
    console.log(`  ${index + 1}. ${comp.quantity}x ${comp.variantTitle} = ${comp.totalQuantity}g`);
  });

  return bestCombination;
}