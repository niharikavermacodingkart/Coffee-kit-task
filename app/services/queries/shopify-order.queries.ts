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
};