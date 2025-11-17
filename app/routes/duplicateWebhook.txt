// routes/webhooks.orders.paid.tsx - FIXED VERSION
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { webhookService } from "../services/webhooks.orders.paid";
import crypto from "crypto";

export const action = async ({ request }: ActionFunctionArgs) => {
  console.log('-------------------- Webhook Action Started ------------------------');
  const shopDomain = request.headers.get('x-shopify-shop-domain');
  const topic = request.headers.get('x-shopify-topic');
  const hmacHeader = request.headers.get('x-shopify-hmac-sha256');
  
  console.log(`📥 Incoming webhook request from: ${shopDomain}`);
  console.log(`📋 Webhook topic: ${topic}`);
  console.log(`🔐 HMAC header present: ${!!hmacHeader}`);

  // Get raw body for HMAC verification before parsing
  const rawBody = await request.text();
  console.log(`📦 Raw body length: ${rawBody.length} characters`);

  // ✅ Custom HMAC Verification for extra security
  console.log('----------- Custom HMAC Verification -----------');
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
      // Calculate HMAC
      const calculatedHmac = crypto
        .createHmac('sha256', secret)
        .update(body, 'utf8')
        .digest('base64');

      // Compare HMACs using timing-safe comparison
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

  // Perform custom HMAC verification
  const customHmacVerified = verifyHMAC(rawBody, hmacHeader);
  if (!customHmacVerified) {
    console.error('🚨 SECURITY ALERT: Custom HMAC verification failed!');
    return new Response("Unauthorized", { status: 401 });
  }

  console.log('✅ Custom HMAC verification passed');

  // ✅ Authenticate webhook using Shopify's built-in HMAC verification
  console.log('----------- Shopify Built-in Authentication -----------');
  
  // Re-create the request with the raw body for Shopify's authentication
  const authenticatedRequest = new Request(request.url, {
    method: request.method,
    headers: request.headers,
    body: rawBody,
  });

  // Declare variables outside try block to access in catch
  let payload: any;
  let shop: string;

  try {
    const { topic: authenticatedTopic, shop: authenticatedShop, payload: authenticatedPayload } = await authenticate.webhook(authenticatedRequest);
    
    // Assign to outer variables
    payload = authenticatedPayload;
    shop = authenticatedShop;

    console.log(`📬 Received webhook: ${authenticatedTopic} from ${shop}`);
    console.log(`🆔 Order ID: ${payload.id}`);
    console.log(`👤 Customer: ${payload.customer?.email || 'Unknown'}`);

    // ✅ Check for duplicate webhooks before processing
    console.log('----------- Duplicate Check -----------');
    const isDuplicate = await webhookService.checkDuplicateWebhook(payload.id, shop, authenticatedTopic);
    
    if (isDuplicate) {
      console.log(`🔄 Duplicate webhook detected for order ${payload.id}, but continuing processing`);
    }

    console.log('----------- Saving Webhook Event -----------');
    // Save webhook event and enqueue processing job
    const webhookEvent = await webhookService.saveWebhookEvent(authenticatedTopic, payload);
    
    console.log(`✅ Webhook event ${webhookEvent.id} saved and queued for processing`);
    console.log(`📊 Webhook event status: ${webhookEvent.status}`);

    // Shopify expects a 200 response quickly
    console.log('----------- Sending Response -----------');
    console.log(`✅ Returning 200 OK response to Shopify`);
    console.log('--------------------- Webhook Action Ended -------------------------');
    
    return new Response("OK", { status: 200 });
  } catch (error) {
    console.log('-------------------- Webhook Error ------------------------');
    console.error("❌ Error handling webhook:", error);
    
    // Check if it's an authentication error from Shopify
    if (error instanceof Error && error.message?.includes('Unable to verify')) {
      console.error('🚨 Shopify authentication failed - potential security issue');
      return new Response("Unauthorized", { status: 401 });
    }
    
    console.log(`🏪 Shop: ${shopDomain}`);
    console.log(`📦 Order: ${payload?.id || 'Unknown'}`);
    
    // Still return 200 for processing errors to prevent Shopify from retrying immediately
    // The job will be retried by BullMQ
    console.log('⚠️  Returning 200 OK despite error to prevent Shopify retries');
    console.log('📌 Job will be retried by BullMQ queue system');
    console.log('--------------------- Webhook Error Ended -------------------------');
    
    return new Response("OK", { status: 200 });
  }
};