// services/queries/shopify-variant.queries.ts

export const shopifyVariantQueries = {
  /**
   * Get variant details via REST API
   */
  async getVariantDetails(
    shop: string,
    accessToken: string,
    variantId: string
  ): Promise<any> {
    console.log(`🔍 Getting variant details for: ${variantId}`);
    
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
      return data.variant;
    } catch (error) {
      console.error(`❌ Error getting variant details:`, error);
      return null;
    }
  },
};