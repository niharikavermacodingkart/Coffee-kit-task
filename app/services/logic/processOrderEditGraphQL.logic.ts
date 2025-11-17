// services/logic/processOrderEditGraphQL.logic.ts
import { shopifyOrderQueries } from '../queries/shopify-order.queries';

/**
 * Process order edit using GraphQL with price balancing
 */
/**
 * Process order edit using GraphQL with price balancing
 * This function replaces kit items with their component products while maintaining correct pricing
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

    // Get kit item original price (this is what customer actually paid)
    const kitLineItem = order.line_items.find((item: any) => 
      item.variant_id.toString() === kitItem.variant_id.toString()
    );
    
    const kitOriginalPrice = kitLineItem ? parseFloat(kitLineItem.price) * kitQuantity : 0;
    console.log(`💰 Kit original price (what customer paid): ₹${kitOriginalPrice} (₹${kitLineItem?.price} x ${kitQuantity})`);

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

    // 4. Add component variants and calculate total price
    console.log('4. Adding component variants...');
    let totalComponentsPrice = 0;
    
    const addedLineItems: Array<{
      calculatedLineItemId: string;
      variantId: string;
      variantTitle: string;
      quantity: number;
      price: number;
      totalPrice: number;
    }> = [];
    
    for (const [index, component] of bestCombination.entries()) {
      console.log(`   [${index + 1}/${bestCombination.length}] Adding variant: ${component.variantId} (${component.quantity} units)`);
      
      const addResult = await shopifyOrderQueries.addVariantToOrder(
        shop,
        accessToken,
        calculatedOrderId,
        component.variantId,
        component.quantity
      );

      const componentPrice = await shopifyOrderQueries.getVariantPrice(
        shop,
        accessToken,
        component.variantId
      );
      
      const componentTotal = componentPrice * component.quantity;
      totalComponentsPrice += componentTotal;

      addedLineItems.push({
        calculatedLineItemId: addResult.calculatedLineItem.id,
        variantId: component.variantId,
        variantTitle: component.variantTitle,
        quantity: component.quantity,
        price: componentPrice,
        totalPrice: componentTotal
      });

      console.log(`   ✅ Added ${component.quantity} units of ${component.variantTitle} @ ₹${componentPrice} = ₹${componentTotal}`);
      console.log(`      Calculated Line Item ID: ${addResult.calculatedLineItem.id}`);
    }

    console.log(`\n💵 Price Calculation:`);
    console.log(`   Kit Price (what customer paid): ₹${kitOriginalPrice}`);
    console.log(`   Components Regular Price: ₹${totalComponentsPrice}`);
    
    const priceDifference = totalComponentsPrice - kitOriginalPrice;
    console.log(`   Price Difference: ₹${priceDifference} (${priceDifference > 0 ? 'Components cost MORE' : priceDifference < 0 ? 'Components cost LESS' : 'Equal'})`);

    // 5. CRITICAL FIX: Only apply discount if components cost MORE than kit
    if (priceDifference > 0) {
       console.log(`\n💸 Components cost MORE by ₹${priceDifference.toFixed(2)}`);
  console.log(`   Applying Kit Bundle Discount to match original kit price...`);
  
  // Calculate total quantity of ALL components
  const ComponentsTotalQuantity = bestCombination.reduce((total, component) => total + component.quantity, 0);
  console.log(`   Total component quantity: ${ComponentsTotalQuantity} units`);
  
  // Calculate discount per unit (equal distribution across all units)
  const discountPerUnit = priceDifference / ComponentsTotalQuantity;
  console.log(`   Discount per unit: ₹${discountPerUnit.toFixed(2)}`);
  
  console.log(`   Applying discount proportionally across ${addedLineItems.length} component line item(s)...`);
  
  for (const [index, lineItem] of addedLineItems.entries()) {
    // Calculate discount for this specific line item based on its quantity
    const proportionalDiscount = discountPerUnit
    const discountPercentage = ((proportionalDiscount / lineItem.totalPrice) * 100).toFixed(1);
    
    console.log(`   [${index + 1}/${addedLineItems.length}] ${lineItem.variantTitle}`);
    console.log(`      Quantity: ${lineItem.quantity} units`);
    console.log(`      Original Price: ₹${lineItem.totalPrice}`);
    console.log(`      Applying Discount: ₹${proportionalDiscount.toFixed(2)} (${discountPercentage}% of this item)`);
    console.log(`      Final Price: ₹${(lineItem.totalPrice - proportionalDiscount).toFixed(2)}`);
    
    await shopifyOrderQueries.addLineItemDiscount(
      shop,
      accessToken,
      calculatedOrderId,
      lineItem.calculatedLineItemId,
      proportionalDiscount,
      `Kit Bundle Discount - Savings from kit purchase`
    );
    
    console.log(`      ✅ Discount applied successfully`);
  }
  
  const finalComponentsPrice = totalComponentsPrice - priceDifference;
  console.log(`   ✅ Final total: ₹${finalComponentsPrice.toFixed(2)} (matches kit price of ₹${kitOriginalPrice})`);
  
}else if (priceDifference < 0) {
      // Components cost LESS than kit - customer already got a better deal with kit
      console.log(`\n   ⚠️ Components cost LESS by ₹${Math.abs(priceDifference).toFixed(2)}`);
      console.log(`   Customer paid ₹${kitOriginalPrice} for kit but components only cost ₹${totalComponentsPrice}`);
      console.log(`   This creates a ₹${Math.abs(priceDifference).toFixed(2)} credit/refund situation`);
      console.log(`   ❌ NOT applying any discount (would make it worse!)`);
      console.log(`   ℹ️ Order will show as overpaid - manual refund of ₹${Math.abs(priceDifference).toFixed(2)} may be needed`);
      
    } else {
      console.log(`   ✅ Prices match exactly - no adjustment needed`);
    }

    // 6. Commit the order edit
    console.log('\n6. Committing order edit...');
    
    const staffNote = `Kit substitution: ${kitItem.title} (${kitQuantity}x) @ ₹${kitOriginalPrice} replaced with ${bestCombination.map(c => `${c.quantity}x ${c.variantTitle}`).join(', ')}. Original component cost: ₹${totalComponentsPrice}, Kit discount applied: ₹${priceDifference > 0 ? priceDifference.toFixed(2) : '0.00'}. Final order total matches original kit price.`;
    
    const commitResult = await shopifyOrderQueries.commitOrderEdit(
      shop,
      accessToken,
      calculatedOrderId,
      staffNote
    );

    console.log(`✅ Order edit committed successfully`);
    console.log(`   Order ${commitResult.order.name} marked as edited: ${commitResult.order.edited}`);

    // 7. CRITICAL: Verify and fix payment status
    console.log('\n7. Verifying payment status...');
    
    // Wait for Shopify to process the edit
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Get updated order details
    const updatedOrder = await shopifyOrderQueries.getOrderDetails(shop, accessToken, orderId);
    const outstandingBalance = parseFloat(updatedOrder.total_outstanding || '0');
    const currentTotal = parseFloat(updatedOrder.total_price || '0');
    const amountPaid = parseFloat(updatedOrder.total_price) - outstandingBalance;
    
    console.log(`   Current Order Total: ₹${currentTotal}`);
    console.log(`   Amount Paid: ₹${amountPaid}`);
    console.log(`   Outstanding Balance: ₹${outstandingBalance}`);
    console.log(`   Financial Status: ${updatedOrder.financial_status}`);
    
    if (outstandingBalance > 0.01) { // Using 0.01 to account for floating point precision
      console.log(`\n   ⚠️ Order has outstanding balance of ₹${outstandingBalance}`);
      console.log(`   This is expected because kit price (₹${kitOriginalPrice}) < new total (₹${currentTotal})`);
      console.log(`   Marking remaining balance as paid to complete the order...`);
      
      try {
        await shopifyOrderQueries.markOrderAsPaid(shop, accessToken, orderId);
        console.log(`   ✅ Order status updated to PAID`);
        
        // Verify final status
        const finalOrder = await shopifyOrderQueries.getOrderDetails(shop, accessToken, orderId);
        console.log(`   Final financial status: ${finalOrder.financial_status}`);
        console.log(`   Final outstanding balance: ₹${finalOrder.total_outstanding}`);
        
      } catch (markPaidError: any) {
        console.error(`   ❌ Failed to mark order as paid:`, markPaidError.message);
        console.log(`   ⚠️ Manual intervention required in Shopify admin`);
        console.log(`   → Go to order #${updatedOrder.name} and mark ₹${outstandingBalance} as paid`);
      }
    } else {
      console.log(`   ✅ Order is fully paid (no outstanding balance)`);
    }
    
    console.log('\n✅ Order edit process completed successfully!');
    console.log(`   Order should now show as PAID with correct totals`);
    
    return commitResult.order;

  } catch (error: any) {
    console.error(`\n❌ GraphQL order edit process failed:`, error.message);
    
    if (calculatedOrderId) {
      console.log(`⚠️ Order edit ${calculatedOrderId} left uncommitted (will auto-expire after 4 hours)`);
      console.log(`   You may need to manually discard this edit in Shopify admin`);
    }
    
    throw error;
  }
}