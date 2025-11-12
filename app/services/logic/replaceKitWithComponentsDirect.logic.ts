// services/logic/replaceKitWithComponentsDirect.logic.ts
import { shopifyVariantQueries } from '../queries/shopify-variant.queries';
import { extractProductInfoFromKit } from './extractProductInfoFromKit.logic';
import { findProductVariantsImproved } from './findProductVariantsImproved.logic';
import { findBestCombinationImproved } from './findBestCombinationImproved.logic';
import { processOrderEditGraphQL } from './processOrderEditGraphQL.logic';
import { saveKitOrderRecord } from './saveKitOrderRecord.logic';

/**
 * Replace kit with component products directly
 */
export async function replaceKitWithComponentsDirect(
  shop: string,
  accessToken: string,
  orderId: string,
  kitItem: any,
  payload: any
): Promise<void> {
  console.log('-------------------- Replace Kit Started ------------------------');
  
  try {
    const kitName = kitItem.title;
    const kitQuantity = kitItem.quantity;
    const kitVariantId = kitItem.variant_id;
    
    console.log(`🔄 Processing kit: ${kitName}`);
    console.log(`📦 Kit Quantity: ${kitQuantity}`);
    console.log(`🏪 Shop: ${shop}`);
    console.log(`🆔 Kit Variant ID: ${kitVariantId}`);

    // ✅ STEP 1: Get kit variant details
    console.log('----------- Getting Kit Variant Details -----------');
    const kitVariantDetails = await shopifyVariantQueries.getVariantDetails(
      shop,
      accessToken,
      kitVariantId
    );
    
    if (!kitVariantDetails) {
      console.error(`❌ Could not get kit variant details`);
      return;
    }

    console.log(`📋 Kit Product Title: ${kitItem.title}`);
    console.log(`📋 Kit Variant Title: ${kitVariantDetails.title}`);
    console.log(`🔍 Kit Options:`, kitVariantDetails.option1, kitVariantDetails.option2, kitVariantDetails.option3);

    // ✅ STEP 2: Extract product information
    const { baseProductName, grindType, kitSize } = extractProductInfoFromKit(
      kitItem.title,
      kitVariantDetails
    );
    
    console.log(`🔍 Base Product Name: "${baseProductName}"`);
    console.log(`🔍 Grind Type: "${grindType}"`);
    console.log(`🔍 Kit Size: ${kitSize}g`);

    // ✅ STEP 3: Search for actual product variants
    console.log('----------- Finding Actual Product Variants -----------');
    const availableVariants = await findProductVariantsImproved(
      shop,
      accessToken,
      baseProductName,
      grindType
    );
    
    console.log(`📊 Available variants found: ${availableVariants.length}`);

    if (availableVariants.length === 0) {
      console.error(`❌ No variants found for: ${baseProductName} (${grindType})`);
      return;
    }

    // ✅ STEP 4: Find best combination
    console.log('----------- Finding Best Combination -----------');
    const totalRequiredQuantity = kitSize * kitQuantity;
    const bestCombination = findBestCombinationImproved(totalRequiredQuantity, availableVariants);
    
    if (!bestCombination || bestCombination.length === 0) {
      console.error(`❌ Cannot fulfill ${totalRequiredQuantity}g with available variants`);
      return;
    }

    console.log(`✅ Best combination found for ${totalRequiredQuantity}g:`);
    bestCombination.forEach((component: any, index: number) => {
      console.log(`  ${index + 1}. ${component.variantTitle} - ${component.quantity} units x ${component.variantSize}g = ${component.totalQuantity}g`);
    });

    // ✅ STEP 5: Process order edit using GraphQL
    console.log('----------- Processing Order Edit (GraphQL) -----------');
    await processOrderEditGraphQL(shop, accessToken, orderId, kitItem, bestCombination, kitQuantity);

    // ✅ STEP 6: Save record
    await saveKitOrderRecord(orderId, kitItem, payload, bestCombination, kitQuantity, totalRequiredQuantity);

    console.log(`🎉 Successfully replaced ${kitQuantity}x ${kitName} with components`);
    
  } catch (error) {
    console.error(`❌ Failed to process kit:`, error);
    throw error;
  }
}