// services/queries/shopify-order.queries.ts

export const shopifyOrderQueries = {
  /**
   * Fetch order details via REST API
   */
  async getOrderDetails(shop: string, accessToken: string, orderId: string): Promise<any> {
    console.log(`🔍 Fetching order details for: ${orderId}`);
    
    try {
      const response = await fetch(
        `https://${shop}/admin/api/2025-10/orders/${orderId}.json`,
        {
          headers: {
            'X-Shopify-Access-Token': accessToken,
            'Content-Type': 'application/json',
          },
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Order API error: ${response.status} - ${errorText}`);
      }

      const data = await response.json();
      return data.order;
    } catch (error) {
      console.error(`❌ Error fetching order details:`, error);
      throw error;
    }
  },

  /**
   * Get variant price via REST API
   */
  async getVariantPrice(shop: string, accessToken: string, variantId: string): Promise<number> {
    console.log(`💰 Fetching price for variant: ${variantId}`);
    
    try {
      const response = await fetch(
        `https://${shop}/admin/api/2025-10/variants/${variantId}.json`,
        {
          headers: {
            'X-Shopify-Access-Token': accessToken,
            'Content-Type': 'application/json',
          },
        }
      );

      if (!response.ok) {
        throw new Error(`Variant API error: ${response.status}`);
      }

      const data = await response.json();
      return parseFloat(data.variant.price);
    } catch (error) {
      console.error(`❌ Error fetching variant price:`, error);
      return 0;
    }
  },

  /**
   * Begin order edit mutation
   */
  async beginOrderEdit(shop: string, accessToken: string, orderId: string): Promise<any> {
    const mutation = `
      mutation orderEditBegin($id: ID!) {
        orderEditBegin(id: $id) {
          calculatedOrder {
            id
            lineItems(first: 50) {
              edges {
                node {
                  id
                  variant {
                    id
                  }
                  quantity
                }
              }
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const variables = {
      id: `gid://shopify/Order/${orderId}`
    };

    const response = await fetch(
      `https://${shop}/admin/api/2025-10/graphql.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: mutation, variables }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to begin order edit: ${response.status} - ${errorText}`);
    }

    const result = await response.json();

    if (result.errors) {
      throw new Error(`GraphQL errors: ${JSON.stringify(result.errors)}`);
    }

    if (result.data.orderEditBegin.userErrors?.length > 0) {
      throw new Error(`User errors: ${JSON.stringify(result.data.orderEditBegin.userErrors)}`);
    }

    return result.data.orderEditBegin;
  },

  /**
   * Set line item quantity mutation
   */
  async setLineItemQuantity(
    shop: string,
    accessToken: string,
    calculatedOrderId: string,
    lineItemId: string,
    quantity: number
  ): Promise<any> {
    const mutation = `
      mutation orderEditSetQuantity($id: ID!, $lineItemId: ID!, $quantity: Int!) {
        orderEditSetQuantity(
          id: $id,
          lineItemId: $lineItemId,
          quantity: $quantity
        ) {
          calculatedLineItem {
            id
            quantity
          }
          calculatedOrder {
            id
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const variables = {
      id: calculatedOrderId,
      lineItemId,
      quantity
    };

    const response = await fetch(
      `https://${shop}/admin/api/2025-10/graphql.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: mutation, variables }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to set quantity: ${errorText}`);
    }

    const result = await response.json();

    if (result.errors || result.data.orderEditSetQuantity.userErrors?.length > 0) {
      throw new Error(
        `Set quantity errors: ${JSON.stringify(result.errors || result.data.orderEditSetQuantity.userErrors)}`
      );
    }

    return result.data.orderEditSetQuantity;
  },

  /**
   * Add variant to order mutation
   */
  async addVariantToOrder(
    shop: string,
    accessToken: string,
    calculatedOrderId: string,
    variantId: string,
    quantity: number
  ): Promise<any> {
    const mutation = `
      mutation orderEditAddVariant($id: ID!, $variantId: ID!, $quantity: Int!) {
        orderEditAddVariant(
          id: $id,
          variantId: $variantId,
          quantity: $quantity
        ) {
          calculatedLineItem {
            id
            title
            quantity
          }
          calculatedOrder {
            id
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const variables = {
      id: calculatedOrderId,
      variantId: `gid://shopify/ProductVariant/${variantId}`,
      quantity
    };

    const response = await fetch(
      `https://${shop}/admin/api/2025-10/graphql.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: mutation, variables }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to add variant: ${errorText}`);
    }

    const result = await response.json();

    if (result.errors || result.data.orderEditAddVariant.userErrors?.length > 0) {
      throw new Error(
        `Add variant errors: ${JSON.stringify(result.errors || result.data.orderEditAddVariant.userErrors)}`
      );
    }

    return result.data.orderEditAddVariant;
  },

  /**
   * Add discount to a specific line item
   * CRITICAL: This applies the kit bundle discount to balance the price difference
   */
  async addLineItemDiscount(
    shop: string,
    accessToken: string,
    calculatedOrderId: string,
    lineItemId: string,
    discountAmount: number,
    description: string
  ): Promise<any> {
    console.log(`💸 Adding discount of ₹${discountAmount.toFixed(2)} to line item`);
    
    // First, get the order currency from the calculated order
    const orderCurrency = await this.getOrderCurrency(shop, accessToken, calculatedOrderId);
    
    const mutation = `
      mutation addDiscountToLineItem($orderEditId: ID!, $lineItemId: ID!, $discount: OrderEditAppliedDiscountInput!) {
        orderEditAddLineItemDiscount(id: $orderEditId, lineItemId: $lineItemId, discount: $discount) {
          calculatedOrder {
            id
            addedLineItems(first: 5) {
              edges {
                node {
                  id
                  quantity
                  discountedUnitPriceSet {
                    shopMoney {
                      amount
                      currencyCode
                    }
                  }
                }
              }
            }
          }
          userErrors {
            message
            field
          }
        }
      }
    `;

    const variables = {
      orderEditId: calculatedOrderId,
      lineItemId: lineItemId,
      discount: {
        description: description,
        fixedValue: {
          amount: discountAmount.toFixed(2),
          currencyCode: orderCurrency
        }
      }
    };

    const response = await fetch(
      `https://${shop}/admin/api/2025-10/graphql.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: mutation, variables }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to add line item discount: ${errorText}`);
    }

    const result = await response.json();

    if (result.errors || result.data.orderEditAddLineItemDiscount.userErrors?.length > 0) {
      throw new Error(
        `Add line item discount errors: ${JSON.stringify(result.errors || result.data.orderEditAddLineItemDiscount.userErrors)}`
      );
    }

    console.log(`   ✅ Discount of ₹${discountAmount.toFixed(2)} applied successfully`);
    return result.data.orderEditAddLineItemDiscount;
  },

  /**
   * Get order currency from calculated order
   */
  async getOrderCurrency(shop: string, accessToken: string, calculatedOrderId: string): Promise<string> {
    const query = `
      query getCalculatedOrder($id: ID!) {
        calculatedOrder(id: $id) {
          id
          currencyCode
        }
      }
    `;

    const variables = {
      id: calculatedOrderId
    };

    const response = await fetch(
      `https://${shop}/admin/api/2025-10/graphql.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query, variables }),
      }
    );

    if (!response.ok) {
      console.warn(`Failed to fetch currency, defaulting to INR`);
      return 'INR';
    }

    const result = await response.json();
    return result.data?.calculatedOrder?.currencyCode || 'INR';
  },

  /**
   * Commit order edit mutation
   */
  async commitOrderEdit(
    shop: string,
    accessToken: string,
    calculatedOrderId: string,
    staffNote: string
  ): Promise<any> {
    const mutation = `
      mutation orderEditCommit($id: ID!, $notifyCustomer: Boolean, $staffNote: String) {
        orderEditCommit(
          id: $id,
          notifyCustomer: $notifyCustomer,
          staffNote: $staffNote
        ) {
          order {
            id
            name
            edited
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const variables = {
      id: calculatedOrderId,
      notifyCustomer: false,
      staffNote
    };

    const response = await fetch(
      `https://${shop}/admin/api/2025-10/graphql.json`,
      {
        method: 'POST',
        headers: {
          'X-Shopify-Access-Token': accessToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: mutation, variables }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to commit order edit: ${errorText}`);
    }

    const result = await response.json();

    if (result.errors || result.data.orderEditCommit.userErrors?.length > 0) {
      throw new Error(
        `Commit errors: ${JSON.stringify(result.errors || result.data.orderEditCommit.userErrors)}`
      );
    }

    return result.data.orderEditCommit;
  },

  /**
   * Mark order as paid manually
   * This is the KEY function to change status from "Partially Paid" to "Paid"
   */
  async markOrderAsPaid(
    shop: string,
    accessToken: string,
    orderId: string
  ): Promise<any> {
    console.log(`💳 Marking order ${orderId} as paid...`);
    
    try {
      // Get current order to check outstanding balance and currency
      const order = await this.getOrderDetails(shop, accessToken, orderId);
      const outstandingBalance = parseFloat(order.total_outstanding || '0');
      const currency = order.currency || 'INR';

      if (outstandingBalance <= 0) {
        console.log(`   ℹ️ Order already fully paid, no action needed`);
        return order;
      }

      console.log(`   Outstanding balance: ${currency} ${outstandingBalance}`);
      console.log(`   Creating manual payment transaction...`);

      // Create a manual transaction to mark the outstanding balance as paid
      const payload = {
        transaction: {
          kind: "capture",
          amount: outstandingBalance.toFixed(2),
          currency: currency,
          gateway: "manual",
          source: "external"
        }
      };

      const response = await fetch(
        `https://${shop}/admin/api/2025-10/orders/${orderId}/transactions.json`,
        {
          method: 'POST',
          headers: {
            'X-Shopify-Access-Token': accessToken,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload)
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to mark as paid: ${errorText}`);
      }

      const result = await response.json();
      console.log(`   ✅ Order marked as PAID with ${currency} ${outstandingBalance} manual transaction`);
      console.log(`   Transaction ID: ${result.transaction.id}`);
      
      return result.transaction;
    } catch (error: any) {
      console.error(`   ❌ Error marking order as paid:`, error.message);
      throw error;
    }
  }
};