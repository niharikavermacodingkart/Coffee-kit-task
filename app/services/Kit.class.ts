// services/Kit.class.ts
import { shopifyProductQueries } from './queries/shopify-product.queries';
import { shopifyOrderQueries } from './queries/shopify-order.queries';
import { shopifyVariantQueries } from './queries/shopify-variant.queries';
import prisma from '../db.server';

/**
 * Kit Service Class
 * Handles kit product processing, variant combination finding, and order editing
 * 
 * @example
 * const kitService = new Kit(shop, accessToken);
 * await kitService.replaceKitWithComponents(orderId, kitItem, payload);
 */
export class Kit {
  private shop: string;
  private accessToken: string;
  private readonly DEFAULT_WEIGHT = 1000; // grams
  private readonly MAX_COMBINATIONS = 20;
  private readonly FLOATING_POINT_PRECISION = 0.01;

  constructor(shop: string, accessToken: string) {
    this.shop = shop;
    this.accessToken = accessToken;
  }

  /**
   * Main entry point: Replace kit with component products
   */
  async replaceKitWithComponents(
    orderId: string,
    kitItem: any,
    payload: any
  ): Promise<void> {
    console.log('-------------------- Replace Kit Started ------------------------');
    
    try {
      const { title: kitName, quantity: kitQuantity, variant_id: kitVariantId } = kitItem;
      
      console.log(`📦 Processing kit: ${kitName}`);
      console.log(`📦 Kit Quantity: ${kitQuantity}`);
      console.log(`🏪 Shop: ${this.shop}`);
      console.log(`🆔 Kit Variant ID: ${kitVariantId}`);

      // Step 1: Get kit variant details
      const kitVariantDetails = await this.getKitVariantDetails(kitVariantId);
      if (!kitVariantDetails) {
        throw new Error('Could not get kit variant details');
      }

      // Step 2: Extract product information
      const { baseProductName, grindType, kitSize } = this.extractProductInfoFromKit(
        kitItem.title,
        kitVariantDetails
      );
      
      console.log(`🔍 Base Product Name: "${baseProductName}"`);
      console.log(`🔍 Grind Type: "${grindType}"`);
      console.log(`🔍 Kit Size: ${kitSize}g`);

      // Step 3: Find available product variants
      const availableVariants = await this.findProductVariants(baseProductName, grindType);
      
      if (availableVariants.length === 0) {
        throw new Error(`No variants found for: ${baseProductName} (${grindType})`);
      }

      // Step 4: Find best combination
      const totalRequiredQuantity = kitSize * kitQuantity;
      const bestCombination = this.findBestCombination(totalRequiredQuantity, availableVariants);
      
      if (!bestCombination || bestCombination.length === 0) {
        throw new Error(`Cannot fulfill ${totalRequiredQuantity}g with available variants`);
      }

      // Step 5: Process order edit
      await this.processOrderEdit(orderId, kitItem, bestCombination, kitQuantity);

      // Step 6: Save record
      await this.saveOrderRecord(orderId, kitItem, payload, bestCombination, kitQuantity, totalRequiredQuantity);

      console.log(`🎉 Successfully replaced ${kitQuantity}x ${kitName} with components`);
      
    } catch (error) {
      console.error(`❌ Failed to process kit:`, error);
      throw error;
    }
  }

  /**
   * Get kit variant details from Shopify
   */
  private async getKitVariantDetails(kitVariantId: string): Promise<any> {
    console.log('----------- Getting Kit Variant Details -----------');
    
    const variantDetails = await shopifyVariantQueries.getVariantDetails(
      this.shop,
      this.accessToken,
      kitVariantId
    );
    
    if (!variantDetails) {
      console.error(`❌ Could not get kit variant details`);
      return null;
    }

    console.log(`📋 Kit Variant Title: ${variantDetails.title}`);
    console.log(`📝 Kit Options:`, variantDetails.option1, variantDetails.option2, variantDetails.option3);

    return variantDetails;
  }

  /**
   * Extract product information from kit product title and variant
   */
  private extractProductInfoFromKit(
    kitProductTitle: string,
    variantDetails: any
  ): { baseProductName: string; grindType: string; kitSize: number } {
    console.log(`🔧 Extracting info from kit product: "${kitProductTitle}"`);
    console.log(`🔧 Variant title: "${variantDetails.title}"`);
    
    // Extract base product name
    let baseProductName = kitProductTitle;
    const kitWords = ['kit', 'set', 'bundle', 'pack', 'collection', 'combo'];
    
    kitWords.forEach(word => {
      const regex = new RegExp(`\\b${word}\\b`, 'gi');
      baseProductName = baseProductName.replace(regex, '');
    });
    
    // Clean up spaces and hyphens
    baseProductName = baseProductName
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-]+|[\s\-]+$/g, '')
      .trim();
    
    console.log(`✅ Base product name: "${baseProductName}"`);

    // Extract grind type from variant options
    let grindType = '';
    const options = [
      variantDetails.option1,
      variantDetails.option2,
      variantDetails.option3
    ].filter(Boolean);
    
    console.log(`🔎 Checking options for grind type:`, options);
    
    for (const option of options) {
      const optionLower = option.toLowerCase();
      if (optionLower.includes('roast') || 
          optionLower.includes('bean') || 
          optionLower === 'whole bean' || 
          optionLower === 'dark roast') {
        grindType = option;
        console.log(`✅ Found grind type: "${grindType}"`);
        break;
      }
    }

    // Extract kit size
    const kitSize = this.extractQuantity(variantDetails.title);
    console.log(`✅ Extracted kit size: ${kitSize}g`);

    return { baseProductName, grindType, kitSize };
  }

  /**
   * Extract quantity in grams from product name
   */
  private extractQuantity(productName: string): number {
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

    return this.DEFAULT_WEIGHT;
  }

  /**
   * Find product variants matching base product and grind type
   */
  private async findProductVariants(
    baseProductName: string,
    grindType: string
  ): Promise<any[]> {
    console.log('-------------------- Find Product Variants Started ------------------------');
    console.log(`🔍 Searching for: "${baseProductName}" with grind type: "${grindType}"`);
    
    try {
      const products = await shopifyProductQueries.searchProductsByTitle(
        this.shop,
        this.accessToken,
        baseProductName
      );
      
      console.log(`📊 Found ${products.length} products matching "${baseProductName}"`);

      const allVariants: any[] = [];

      for (const product of products) {
        console.log(`📦 Product: ${product.title}`);
        
        // Skip kit products
        if (product.title.toLowerCase().includes('kit')) {
          console.log(`   ⏭️ Skipping kit product`);
          continue;
        }
        
        console.log(`   Found ${product.variants.length} variants`);
        
        for (const variant of product.variants) {
          // Skip out of stock
          if (variant.inventory_quantity <= 0) {
            console.log(`   ⏭️ Skipping out-of-stock: ${variant.title}`);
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
            console.log(`   ⏭️ Skipping different grind type: ${variant.title}`);
            continue;
          }

          const variantSize = this.extractQuantity(variant.title);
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

      console.log(`📋 Total matching variants: ${allVariants.length}`);
      return allVariants;
    } catch (error) {
      console.error(`❌ Error finding variants:`, error);
      return [];
    }
  }

  /**
   * Find best combination of variants to fulfill required quantity
   */
  private findBestCombination(
    requiredQuantity: number,
    availableVariants: any[]
  ): any[] | null {
    console.log('-------------------- Find Best Combination Started ------------------------');
    console.log(`🎯 Required quantity: ${requiredQuantity}g`);
    
    const sortedVariants = [...availableVariants].sort((a, b) => b.variantSize - a.variantSize);
    
    console.log('📦 Available variants (sorted by size):');
    sortedVariants.forEach((variant, index) => {
      console.log(`  ${index + 1}. ${variant.title} - ${variant.variantSize}g (Stock: ${variant.inventory})`);
    });

    const allCombinations: any[][] = [];

    // Try different strategies
    const greedyCombination = this.findGreedyCombination(requiredQuantity, sortedVariants);
    if (greedyCombination) allCombinations.push(greedyCombination);

    const minimalCombination = this.findMinimalCombination(requiredQuantity, sortedVariants);
    if (minimalCombination) allCombinations.push(minimalCombination);

    const balancedCombination = this.findBalancedCombination(requiredQuantity, sortedVariants);
    if (balancedCombination) allCombinations.push(balancedCombination);

    if (allCombinations.length === 0) {
      console.log(`❌ No valid combination found`);
      return null;
    }

    // Choose best combination
    const bestCombination = allCombinations.reduce((best, current) => {
      const currentTotal = current.reduce((sum, c) => sum + c.totalQuantity, 0);
      const bestTotal = best.reduce((sum, c) => sum + c.totalQuantity, 0);
      
      if (currentTotal === requiredQuantity && bestTotal !== requiredQuantity) return current;
      if (bestTotal === requiredQuantity && currentTotal !== requiredQuantity) return best;
      if (current.length < best.length) return current;
      if (best.length < current.length) return best;
      if (currentTotal < bestTotal) return current;
      return best;
    });

    const totalFulfilled = bestCombination.reduce((sum, comp) => sum + comp.totalQuantity, 0);
    console.log(`✅ Best combination found! Components: ${bestCombination.length}`);
    console.log(`📊 Total fulfilled: ${totalFulfilled}g (Required: ${requiredQuantity}g)`);
    
    bestCombination.forEach((comp, index) => {
      console.log(`  ${index + 1}. ${comp.quantity}x ${comp.variantTitle} = ${comp.totalQuantity}g`);
    });

    return bestCombination;
  }

  /**
   * Greedy approach: use largest sizes first
   */
  private findGreedyCombination(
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

    // Cover remaining with smallest suitable unit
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

  /**
   * Minimal combination: try exact matches
   */
  private findMinimalCombination(
    requiredQuantity: number,
    sortedVariants: any[]
  ): any[] | null {
    // Single variant exact match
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

    // Multiple units of same size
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

  /**
   * Balanced combination: try different size combinations
   */
  private findBalancedCombination(
    requiredQuantity: number,
    sortedVariants: any[]
  ): any[] | null {
    const combinations: any[][] = [];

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
      if (remaining < 0 || combinations.length > this.MAX_COMBINATIONS) return;

      for (let i = startIndex; i < variants.length; i++) {
        const variant = variants[i];
        if (variant.inventory > 0) {
          const maxUnits = Math.min(
            variant.inventory,
            Math.ceil(remaining / variant.variantSize)
          );
          
          for (let units = 1; units <= maxUnits; units++) {
            const totalQuantity = units * variant.variantSize;
            if (totalQuantity <= remaining + variant.variantSize) {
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

  /**
   * Process order edit using GraphQL with price balancing
   */
  private async processOrderEdit(
    orderId: string,
    kitItem: any,
    bestCombination: any[],
    kitQuantity: number
  ): Promise<any> {
    console.log('----------- Processing Order Edit (GraphQL) -----------');
    
    let calculatedOrderId: string | null = null;
    
    try {
      // Check order status
      console.log('0. Checking order status...');
      const order = await shopifyOrderQueries.getOrderDetails(this.shop, this.accessToken, orderId);
      
      console.log(`   Order Status: ${order.financial_status}`);
      console.log(`   Fulfillment Status: ${order.fulfillment_status || 'unfulfilled'}`);
      console.log(`   Cancelled: ${order.cancelled_at ? 'Yes' : 'No'}`);
      
      if (order.cancelled_at) {
        throw new Error('Order is cancelled');
      }

      // Get kit original price
      const kitLineItem = order.line_items.find((item: any) => 
        item.variant_id.toString() === kitItem.variant_id.toString()
      );
      
      const kitOriginalPrice = kitLineItem ? parseFloat(kitLineItem.price) * kitQuantity : 0;
      console.log(`💰 Kit original price: ₹${kitOriginalPrice} (₹${kitLineItem?.price} x ${kitQuantity})`);

      // Begin order edit
      console.log('1. Beginning order edit...');
      const beginResult = await shopifyOrderQueries.beginOrderEdit(this.shop, this.accessToken, orderId);
      
      calculatedOrderId = beginResult.calculatedOrder.id;
      const calculatedLineItems = beginResult.calculatedOrder.lineItems.edges;
      
      console.log(`✅ Order edit started: ${calculatedOrderId}`);

      // Find calculated line item for kit
      console.log('2. Finding calculated line item for kit...');
      let calculatedKitLineItemId: string | null = null;
      
      for (const edge of calculatedLineItems) {
        const lineItem = edge.node;
        const variantId = lineItem.variant?.id?.split('/').pop();
        
        if (variantId === kitItem.variant_id.toString()) {
          calculatedKitLineItemId = lineItem.id;
          console.log(`   ✅ Found matching calculated line item: ${calculatedKitLineItemId}`);
          break;
        }
      }

      if (!calculatedKitLineItemId) {
        throw new Error(`Kit variant not found in calculated order`);
      }

      // Remove kit item
      console.log('3. Removing kit item...');
      if (!calculatedOrderId) {
        throw new Error('Calculated order ID is null');
      }
      
      await shopifyOrderQueries.setLineItemQuantity(
        this.shop,
        this.accessToken,
        calculatedOrderId,
        calculatedKitLineItemId,
        0
      );
      console.log(`✅ Kit line item removed`);

      // Add component variants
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
        console.log(`   [${index + 1}/${bestCombination.length}] Adding: ${component.variantId}`);
        
        const addResult = await shopifyOrderQueries.addVariantToOrder(
          this.shop,
          this.accessToken,
          calculatedOrderId,
          component.variantId,
          component.quantity
        );

        const componentPrice = await shopifyOrderQueries.getVariantPrice(
          this.shop,
          this.accessToken,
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

        console.log(`   ✅ Added ${component.quantity} units @ ₹${componentPrice} = ₹${componentTotal}`);
      }

      console.log(`\n💵 Price Calculation:`);
      console.log(`   Kit Price: ₹${kitOriginalPrice}`);
      console.log(`   Components Price: ₹${totalComponentsPrice}`);
      
      const priceDifference = totalComponentsPrice - kitOriginalPrice;
      console.log(`   Difference: ₹${priceDifference}`);

      // Apply discount if needed
      if (priceDifference > 0) {
        console.log(`\n💸 Applying Kit Bundle Discount...`);
        
        const totalQuantity = bestCombination.reduce((sum, c) => sum + c.quantity, 0);
        const discountPerUnit = priceDifference / totalQuantity;
        
        console.log(`   Total units: ${totalQuantity}`);
        console.log(`   Discount per unit: ₹${discountPerUnit.toFixed(2)}`);
        
        for (const [index, lineItem] of addedLineItems.entries()) {
          const proportionalDiscount = discountPerUnit;
          const discountPercentage = ((proportionalDiscount / lineItem.totalPrice) * 100).toFixed(1);
          
          console.log(`   [${index + 1}] ${lineItem.variantTitle}`);
          console.log(`      Discount: ₹${proportionalDiscount.toFixed(2)} (${discountPercentage}%)`);
          
          await shopifyOrderQueries.addLineItemDiscount(
            this.shop,
            this.accessToken,
            calculatedOrderId,
            lineItem.calculatedLineItemId,
            proportionalDiscount,
            `Kit Bundle Discount - Savings from kit purchase`
          );
          
          console.log(`      ✅ Discount applied`);
        }
        
        console.log(`   ✅ Final total: ₹${kitOriginalPrice}`);
        
      } else if (priceDifference < 0) {
        console.log(`\n   ⚠️ Components cost LESS by ₹${Math.abs(priceDifference).toFixed(2)}`);
        console.log(`   ❌ NOT applying discount`);
        console.log(`   ℹ️ Manual refund of ₹${Math.abs(priceDifference).toFixed(2)} may be needed`);
      } else {
        console.log(`   ✅ Prices match exactly`);
      }

      // Commit order edit
      console.log('\n6. Committing order edit...');
      
      const staffNote = `Kit substitution: ${kitItem.title} (${kitQuantity}x) @ ₹${kitOriginalPrice} replaced with ${bestCombination.map(c => `${c.quantity}x ${c.variantTitle}`).join(', ')}. Component cost: ₹${totalComponentsPrice}, Discount: ₹${priceDifference > 0 ? priceDifference.toFixed(2) : '0.00'}.`;
      
      const commitResult = await shopifyOrderQueries.commitOrderEdit(
        this.shop,
        this.accessToken,
        calculatedOrderId,
        staffNote
      );

      console.log(`✅ Order edit committed`);

      // Verify payment status
      console.log('\n7. Verifying payment status...');
      
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      const updatedOrder = await shopifyOrderQueries.getOrderDetails(this.shop, this.accessToken, orderId);
      const outstandingBalance = parseFloat(updatedOrder.total_outstanding || '0');
      
      console.log(`   Outstanding Balance: ₹${outstandingBalance}`);
      console.log(`   Financial Status: ${updatedOrder.financial_status}`);
      
      if (outstandingBalance > this.FLOATING_POINT_PRECISION) {
        console.log(`\n   ⚠️ Outstanding balance: ₹${outstandingBalance}`);
        console.log(`   Marking as paid...`);
        
        try {
          await shopifyOrderQueries.markOrderAsPaid(this.shop, this.accessToken, orderId);
          console.log(`   ✅ Order marked as PAID`);
          
          const finalOrder = await shopifyOrderQueries.getOrderDetails(this.shop, this.accessToken, orderId);
          console.log(`   Final status: ${finalOrder.financial_status}`);
          
        } catch (markPaidError: any) {
          console.error(`   ❌ Failed to mark as paid:`, markPaidError.message);
          console.log(`   ⚠️ Manual intervention required`);
        }
      } else {
        console.log(`   ✅ Order fully paid`);
      }
      
      console.log('\n✅ Order edit completed successfully!');
      
      return commitResult.order;

    } catch (error: any) {
      console.error(`\n❌ Order edit failed:`, error.message);
      
      if (calculatedOrderId) {
        console.log(`⚠️ Order edit ${calculatedOrderId} left uncommitted`);
      }
      
      throw error;
    }
  }

  /**
   * Save kit order record to database
   */
  private async saveOrderRecord(
    orderId: string,
    kitItem: any,
    payload: any,
    bestCombination: any[],
    kitQuantity: number,
    totalQuantity: number
  ): Promise<void> {
    if (bestCombination.length > 0) {
      const kitOrderData = {
        order_id: orderId.toString(),
        added_variant_id: bestCombination[0].variantId,
        customer_email: payload.customer?.email || "unknown@example.com",
        quantity: totalQuantity,
        ordered_at: new Date(payload.created_at),
        notes: `Replaced ${kitQuantity}x ${kitItem.title} with ${bestCombination.map(c => `${c.quantity}x ${c.variantTitle}`).join(', ')}`,
      };
      
      await prisma.kitOrder.create({
        data: kitOrderData,
      });
      
      console.log(`✅ Kit order record saved`);
    }
  }

  /**
   * Extract shop domain from webhook payload (static utility)
   */
  static extractShopDomain(payload: any): string | null {
    if (payload.shop_domain) return payload.shop_domain;
    
    if (payload.customer?.default_address?.shop) {
      return payload.customer.default_address.shop;
    }
    
    if (payload.order_status_url) {
      const match = payload.order_status_url.match(/https:\/\/([^.]+)\.myshopify\.com/);
      if (match) return `${match[1]}.myshopify.com`;
    }
    
    return null;
  }
}

export default Kit;