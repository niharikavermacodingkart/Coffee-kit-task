// routes/webhooks.orders.paid.tsx
import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { webhookService } from "../services/webhooks.orders.paid";

export const action = async ({ request }: ActionFunctionArgs) => {
  console.log('-------------------- Webhook Action Started ------------------------');
  console.log(`📥 Incoming webhook request from: ${request.headers.get('x-shopify-shop-domain')}`);
  console.log(`📋 Webhook topic: ${request.headers.get('x-shopify-topic')}`);
  
  // ✅ Authenticate webhook using Shopify's built-in HMAC verification
  console.log('----------- Authenticating Webhook -----------');
  const { topic, shop, payload } = await authenticate.webhook(request);

  console.log(`📬 Received webhook: ${topic} from ${shop}`);
  console.log(`🆔 Order ID: ${payload.id}`);
  console.log(`👤 Customer: ${payload.customer?.email || 'Unknown'}`);

  try {
    console.log('----------- Saving Webhook Event -----------');
    // Save webhook event and enqueue processing job
    const webhookEvent = await webhookService.saveWebhookEvent(topic, payload);
    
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
    // console.log(`📋 Error message: ${error.message}`);
    console.log(`🏪 Shop: ${shop}`);
    console.log(`📦 Order: ${payload.id}`);
    
    // Still return 200 to prevent Shopify from retrying immediately
    // The job will be retried by BullMQ
    console.log('⚠️  Returning 200 OK despite error to prevent Shopify retries');
    console.log('📌 Job will be retried by BullMQ queue system');
    console.log('--------------------- Webhook Error Ended -------------------------');
    
    return new Response("OK", { status: 200 });
  }
};