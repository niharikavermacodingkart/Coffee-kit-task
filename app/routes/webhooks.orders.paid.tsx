// routes/webhooks.orders.paid.tsx - SIMPLIFIED VERSION
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { webhookService } from "../services/webhooks.orders.paid";
import crypto from "crypto";

export const action = async ({ request }: ActionFunctionArgs) => {
  console.log('-------------------- Webhook Action Started ------------------------');
  const shopDomain = request.headers.get('x-shopify-shop-domain');
  const topic = request.headers.get('x-shopify-topic');
  
  console.log(`🔥 Incoming webhook request from: ${shopDomain}`);
  console.log(`📋 Webhook topic: ${topic}`);

  // Get raw body for HMAC verification
  const rawBody = await request.text();
  console.log(`📦 Raw body length: ${rawBody.length} characters`);

  // ✅ HMAC Verification
  const hmacHeader = request.headers.get('x-shopify-hmac-sha256');
  const verifyHMAC = (body: string, hmac: string | null): boolean => {
    if (!hmac) {
      console.error('❌ HMAC header missing');
      return false;
    }

    const secret = process.env.SHOPIFY_API_SECRET;
    if (!secret) {
      console.error('❌ SHOPIFY_API_SECRET not found in environment');
      return false;
    }

    try {
      const calculatedHmac = crypto
        .createHmac('sha256', secret)
        .update(body, 'utf8')
        .digest('base64');

      const isVerified = crypto.timingSafeEqual(
        Buffer.from(hmac),
        Buffer.from(calculatedHmac)
      );

      console.log(`🔐 Custom HMAC verification: ${isVerified ? '✅ SUCCESS' : '❌ FAILED'}`);
      return isVerified;
    } catch (error) {
      console.error('❌ Error during HMAC verification:', error);
      return false;
    }
  };

  const customHmacVerified = verifyHMAC(rawBody, hmacHeader);
  if (!customHmacVerified) {
    console.error('🚨 SECURITY ALERT: Custom HMAC verification failed!');
    return new Response("Unauthorized", { status: 401 });
  }

  console.log('✅ Custom HMAC verification passed');

  // ✅ Shopify Authentication
  console.log('----------- Shopify Built-in Authentication -----------');
  
  const authenticatedRequest = new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: rawBody,
  });

  try {
    const { topic: authenticatedTopic, shop: authenticatedShop, payload: authenticatedPayload } = await authenticate.webhook(authenticatedRequest);
    
    console.log(`🔬 Received webhook: ${authenticatedTopic} from ${authenticatedShop}`);
    console.log(`🆔 Order ID: ${authenticatedPayload.id}`);

    console.log('----------- ALWAYS Saving Webhook Event -----------');
    
    // ✅ CRITICAL FIX: ALWAYS save webhook event (no duplicate check here)
    const webhookEvent = await webhookService.saveWebhookEvent(authenticatedTopic, authenticatedPayload);
    
    console.log(`✅ Webhook event ${webhookEvent.id} saved and queued for processing`);
    console.log(`📊 Webhook event status: ${webhookEvent.status}`);

    console.log('----------- Sending Response -----------');
    console.log(`✅ Returning 200 OK response to Shopify`);
    console.log('--------------------- Webhook Action Ended -------------------------');
    
    return new Response("OK", { status: 200 });
  } catch (error) {
    console.log('-------------------- Webhook Error ------------------------');
    console.error("❌ Error handling webhook:", error);
    
    if (error instanceof Error && error.message?.includes('Unable to verify')) {
      console.error('🚨 Shopify authentication failed - potential security issue');
      return new Response("Unauthorized", { status: 401 });
    }
    
    console.log('⚠️  Returning 200 OK despite error to prevent Shopify retries');
    console.log('--------------------- Webhook Error Ended -------------------------');
    
    return new Response("OK", { status: 200 });
  }
};