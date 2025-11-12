// services/logic/extractProductInfoFromKit.logic.ts
import { extractQuantity } from './extractQuantity.logic';

/**
 * Extract product information from kit product title and variant details
 */
export function extractProductInfoFromKit(
  kitProductTitle: string,
  variantDetails: any
): {
  baseProductName: string;
  grindType: string;
  kitSize: number;
} {
  console.log(`🔧 Extracting info from kit product: "${kitProductTitle}"`);
  console.log(`🔧 Variant title: "${variantDetails.title}"`);
  
  // Extract base product name by removing "Kit" and other kit-related words
  let baseProductName = kitProductTitle;
  const kitWords = ['kit', 'set', 'bundle', 'pack', 'collection', 'combo'];
  
  kitWords.forEach(word => {
    const regex = new RegExp(`\\b${word}\\b`, 'gi');
    baseProductName = baseProductName.replace(regex, '');
  });
  
  // Clean up extra spaces and hyphens
  baseProductName = baseProductName.replace(/\s+/g, ' ').trim();
  baseProductName = baseProductName.replace(/^[\s\-]+|[\s\-]+$/g, '').trim();
  
  console.log(`✅ Base product name after trimming: "${baseProductName}"`);

  // Extract grind type from variant options
  let grindType = '';
  
  // Check option1, option2, option3 for grind type
  const options = [
    variantDetails.option1,
    variantDetails.option2,
    variantDetails.option3
  ].filter(Boolean);
  
  console.log(`🔍 Checking options for grind type:`, options);
  
  // Look for grind type in options
  for (const option of options) {
    const optionLower = option.toLowerCase();
    if (optionLower.includes('roast') || 
        optionLower.includes('bean') || 
        optionLower === 'whole bean' || 
        optionLower === 'dark roast') {
      grindType = option;
      console.log(`✅ Found grind type in options: "${grindType}"`);
      break;
    }
  }

  // Extract kit size from variant title
  const kitSize = extractQuantity(variantDetails.title);
  console.log(`✅ Extracted kit size: ${kitSize}g`);

  return {
    baseProductName,
    grindType,
    kitSize
  };
}