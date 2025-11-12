// services/logic/findProductVariantsImproved.logic.ts
import { shopifyProductQueries } from '../queries/shopify-product.queries';
import { extractQuantity } from './extractQuantity.logic';

/**
 * Find product variants with proper filtering
 */
export async function findProductVariantsImproved(
  shop: string,
  accessToken: string,
  baseProductName: string,
  grindType: string
): Promise<any[]> {
  console.log('-------------------- Find Product Variants (Improved) Started ------------------------');
  console.log(`🔍 Searching for product: "${baseProductName}" with grind type: "${grindType}"`);
  
  try {
    const products = await shopifyProductQueries.searchProductsByTitle(
      shop,
      accessToken,
      baseProductName
    );
    
    console.log(`📊 Found ${products.length} products matching "${baseProductName}"`);

    const allVariants: any[] = [];

    for (const product of products) {
      console.log(`📦 Product: ${product.title}`);
      
      // Skip kit products
      if (product.title.toLowerCase().includes('kit')) {
        console.log(`   ⏭️ Skipping kit product: ${product.title}`);
        continue;
      }
      
      console.log(`   Found ${product.variants.length} variants`);
      
      for (const variant of product.variants) {
        // Only include variants with inventory
        if (variant.inventory_quantity <= 0) {
          console.log(`   ⏭️ Skipping out-of-stock variant: ${variant.title}`);
          continue;
        }

        // Match grind type
        const variantOptions = [
          variant.option1,
          variant.option2,
          variant.option3
        ].filter(Boolean).map(o => o.toLowerCase());

        const grindTypeLower = grindType.toLowerCase();
        const hasMatchingGrindType = variantOptions.some(opt => 
          opt === grindTypeLower || 
          (grindTypeLower.includes('roast') && opt.includes('roast')) ||
          (grindTypeLower.includes('bean') && opt.includes('bean'))
        );

        if (!hasMatchingGrindType) {
          console.log(`   ⏭️ Skipping variant with different grind type: ${variant.title}`);
          continue;
        }

        const variantSize = extractQuantity(variant.title);
        const variantData = {
          variantId: variant.id.toString(),
          title: variant.title,
          inventory: variant.inventory_quantity,
          variantSize: variantSize,
          productTitle: product.title,
        };
        
        console.log(`   ✅ Variant: ${variant.title} - ${variantSize}g (Stock: ${variant.inventory_quantity})`);
        allVariants.push(variantData);
      }
    }

    console.log(`📋 Total matching variants with stock: ${allVariants.length}`);
    return allVariants;
  } catch (error) {
    console.error(`❌ Error finding variants:`, error);
    return [];
  }
}