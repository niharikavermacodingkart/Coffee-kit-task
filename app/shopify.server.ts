import "@shopify/shopify-app-react-router/adapters/node";
import {
  ApiVersion,
  AppDistribution,
  shopifyApp,
  DeliveryMethod,
} from "@shopify/shopify-app-react-router/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import prisma from "./db.server";

const shopify = shopifyApp({
  apiKey: process.env.SHOPIFY_API_KEY!,
  apiSecretKey: process.env.SHOPIFY_API_SECRET!,
  apiVersion: ApiVersion.October25, // keep consistent with your app version
  scopes: process.env.SCOPES?.split(","),
  appUrl: process.env.SHOPIFY_APP_URL!,
  authPathPrefix: "/auth",
  sessionStorage: new PrismaSessionStorage(prisma),
  distribution: AppDistribution.AppStore,

  // ✅ Webhooks configuration
  webhooks: {
    ORDERS_PAID: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/orders/paid",
    },
  },

  // ✅ Correct hooks property syntax and type-safe callback
  hooks: {
    afterAuth: async ({ session }: { session: any }) => {
      console.log("✅ AFTER AUTH HOOK TRIGGERED");
      console.log("Shop:", session.shop);

      try {
        // ✅ Must call registerWebhooks with { session }
        const response = await shopify.registerWebhooks({ session });
        console.log("📬 Webhook registration result:");
        console.log(JSON.stringify(response, null, 2));
      } catch (err) {
        console.error("❌ Webhook registration failed:", err);
      }
    },
  },

  ...(process.env.SHOP_CUSTOM_DOMAIN
    ? { customShopDomains: [process.env.SHOP_CUSTOM_DOMAIN] }
    : {}),
});

export default shopify;

// ✅ Export required helpers
export const {
  addDocumentResponseHeaders,
  authenticate,
  unauthenticated,
  login,
  registerWebhooks,
  sessionStorage,
} = shopify;

export const apiVersion = ApiVersion.October25;
