// services/logic/extractQuantity.logic.ts

/**
 * Extract quantity in grams from product name
 */
export function extractQuantity(productName: string): number {
  const weightPatterns = [
    { pattern: /(\d+(?:\.\d+)?)\s*kg\b/i, multiplier: 1000 },
    { pattern: /(\d+(?:\.\d+)?)\s*kgs\b/i, multiplier: 1000 },
    { pattern: /(\d+(?:\.\d+)?)\s*g\b/i, multiplier: 1 },
    { pattern: /(\d+(?:\.\d+)?)\s*gm\b/i, multiplier: 1 },
    { pattern: /(\d+(?:\.\d+)?)\s*grams\b/i, multiplier: 1 },
  ];

  for (const { pattern, multiplier } of weightPatterns) {
    const match = productName.match(pattern);
    if (match) {
      return parseFloat(match[1]) * multiplier;
    }
  }

  return 1000; // default
}