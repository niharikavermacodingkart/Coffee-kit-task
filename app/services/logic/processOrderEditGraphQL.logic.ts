// services/logic/processOrderEditGraphQL.logic.ts
import { shopifyOrderQueries } from '../queries/shopify-order.queries';

/**
 * Process order edit using GraphQL
 */
export async function processOrderEditGraphQL(
  shop: string,
  accessToken: string,
  orderId: string,
  kitItem: any,
  bestCombination: any[],
  kitQuantity: number
): Promise<any> {
  console.log('----------- Processing Order Edit (GraphQL) -----------');
  
  let calculatedOrderId: string | null = null;
  
  try {
    // 0. Check order status first
    console.log('0. Checking order status...');
    const order = await shopifyOrderQueries.getOrderDetails(shop, accessToken, orderId);
    
    console.log(`   Order Status: ${order.financial_status}`);
    console.log(`   Fulfillment Status: ${order.fulfillment_status || 'unfulfilled'}`);
    console.log(`   Cancelled: ${order.cancelled_at ? 'Yes' : 'No'}`);
    
    if (order.cancelled_at) {
      console.error(`   ❌ Order is cancelled, cannot edit`);
      throw new Error('Order is cancelled');
    }

    // 1. Begin Order Edit
    console.log('1. Beginning order edit...');
    const beginResult = await shopifyOrderQueries.beginOrderEdit(shop, accessToken, orderId);
    
    calculatedOrderId = beginResult.calculatedOrder.id;
    const calculatedLineItems = beginResult.calculatedOrder.lineItems.edges;
    
    console.log(`✅ Order edit started: ${calculatedOrderId}`);
    console.log(`   Found ${calculatedLineItems.length} line items in calculated order`);

    // 2. Find the CalculatedLineItem ID for our kit item
    console.log('2. Finding calculated line item for kit...');
    console.log(`   Looking for kit variant ID: ${kitItem.variant_id}`);
    
    let calculatedKitLineItemId: string | null = null;
    
    for (const edge of calculatedLineItems) {
      const lineItem = edge.node;
      // Extract numeric ID from variant GID
      const variantId = lineItem.variant?.id?.split('/').pop();
      
      console.log(`   Checking line item: ${lineItem.id}, variant: ${variantId}`);
      
      if (variantId === kitItem.variant_id.toString()) {
        calculatedKitLineItemId = lineItem.id;
        console.log(`   ✅ Found matching calculated line item: ${calculatedKitLineItemId}`);
        break;
      }
    }

    if (!calculatedKitLineItemId) {
      console.error(`   ❌ Could not find calculated line item for kit variant ${kitItem.variant_id}`);
      throw new Error(`Kit variant not found in calculated order`);
    }

    // 3. Set quantity to 0 to remove the kit item
    console.log('3. Removing kit item by setting quantity to 0...');
    if (!calculatedOrderId) {
  throw new Error('Calculated order ID is null');
}
    await shopifyOrderQueries.setLineItemQuantity(
      shop,
      accessToken,
      calculatedOrderId,
      calculatedKitLineItemId,
      0
    );
    console.log(`✅ Kit line item removed (quantity set to 0)`);

    // 4. Add component variants
    console.log('4. Adding component variants...');
    for (const [index, component] of bestCombination.entries()) {
      console.log(`   [${index + 1}/${bestCombination.length}] Adding variant: ${component.variantId} (${component.quantity} units)`);
      
      await shopifyOrderQueries.addVariantToOrder(
        shop,
        accessToken,
        calculatedOrderId,
        component.variantId,
        component.quantity
      );

      console.log(`   ✅ Added ${component.quantity} units of ${component.variantTitle}`);
    }

    // 5. Commit the order edit
    console.log('5. Committing order edit...');
    
    const staffNote = `Kit substitution: ${kitItem.title} (${kitQuantity}x) replaced with ${bestCombination.map(c => `${c.quantity}x ${c.variantTitle}`).join(', ')}`;
    
    const commitResult = await shopifyOrderQueries.commitOrderEdit(
      shop,
      accessToken,
      calculatedOrderId,
      staffNote
    );

    console.log(`✅ Order edit committed successfully`);
    console.log(`   Order ${commitResult.order.name} marked as edited: ${commitResult.order.edited}`);
    
    return commitResult.order;

  } catch (error) {
    console.error(`❌ GraphQL order edit process failed:`, error);
    
    if (calculatedOrderId) {
      console.log(`⚠️ Order edit ${calculatedOrderId} left uncommitted (will auto-expire after 4 hours)`);
    }
    
    throw error;
  }
}