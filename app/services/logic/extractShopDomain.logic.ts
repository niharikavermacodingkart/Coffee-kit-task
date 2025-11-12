// services/logic/extractShopDomain.logic.ts

/**
 * Extract shop domain from webhook payload
 */
export function extractShopDomain(payload: any): string | null {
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