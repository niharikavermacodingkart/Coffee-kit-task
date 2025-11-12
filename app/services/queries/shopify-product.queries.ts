// services/queries/shopify-product.queries.ts

export const shopifyProductQueries = {
  /**
   * Search products by title via REST API
   */
  async searchProductsByTitle(
    shop: string,
    accessToken: string,
    productTitle: string,
    limit: number = 50
  ): Promise<any[]> {
    console.log(`🔍 Searching for products with title: "${productTitle}"`);
    
    try {
      const response = await fetch(
        `https://${shop}/admin/api/2025-10/products.json?title=${encodeURIComponent(productTitle)}&limit=${limit}`,
        {
          headers: {
            'X-Shopify-Access-Token': accessToken,
            'Content-Type': 'application/json',
          },
        }
      );

      if (!response.ok) {
        throw new Error(`REST API error: ${response.status}`);
      }

      const data = await response.json();
      return data.products || [];
    } catch (error) {
      console.error(`❌ Error searching products:`, error);
      return [];
    }
  },
};