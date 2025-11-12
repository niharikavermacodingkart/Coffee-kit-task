// utils/shopify-graphql.ts
import { shopifyApi, ApiVersion, Session } from '@shopify/shopify-api';
import { restResources } from "@shopify/shopify-api/rest/admin/2024-01";

/**
 * Simple GraphQL client for background jobs
 */
export async function createGraphQLClient(sessionData: any) {
  const shopify = shopifyApi({
    apiKey: process.env.SHOPIFY_API_KEY!,
    apiSecretKey: process.env.SHOPIFY_API_SECRET!,
    apiVersion: ApiVersion.October25,
    scopes: process.env.SCOPES?.split(',') || ['write_orders'],
    hostName: process.env.SHOPIFY_APP_URL?.replace(/https?:\/\//, '') || 'localhost:3000',
    isEmbeddedApp: true,
    restResources,
  });

  const session = new Session({
    id: sessionData.id,
    shop: sessionData.shop,
    state: sessionData.state || 'offline',
    isOnline: sessionData.isOnline || false,
    accessToken: sessionData.accessToken,
    scope: sessionData.scope || process.env.SCOPES?.split(',')?.[0] || 'write_orders',
    expires: sessionData.expires ? new Date(sessionData.expires) : new Date(Date.now() + 3600000),
    onlineAccessInfo: sessionData.onlineAccessInfo ? JSON.parse(sessionData.onlineAccessInfo as string) : undefined,
  });

  return new shopify.clients.Graphql({ session });
}