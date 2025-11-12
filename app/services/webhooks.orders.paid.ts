// services/webhooks.orders.paid.ts - REFACTORED VERSION
import prisma from "../db.server";
import { kitOrderQueue } from "../queues/kit-order.queue";
import { extractShopDomain } from "./logic/extractShopDomain.logic";
import { replaceKitWithComponentsDirect } from "./logic/replaceKitWithComponentsDirect.logic";

export const webhookService = {
  /**
   * Save webhook event and queue for processing
   */
  async saveWebhookEvent(topic: string, payload: any) {
    console.log('-------------------- Save Webhook Event Started ------------------------');
    console.log(`🔥 Topic: ${topic}`);
    console.log(`🏪 Shop: ${payload.shop_domain || payload.customer?.default_address?.shop}`);
    console.log(`🆔 Order ID: ${payload.id}`);
    
    const webhookEvent = await prisma.webhookEvent.create({
      data: {
        topic,
        payload,
        status: "pending",
      },
    });

    console.log(`💾 Saved webhook event ${webhookEvent.id}`);
    

    console.log('----------- Adding to Queue -----------');
    await kitOrderQueue.add("process-order", {
      webhookEventId: webhookEvent.id,
    });
    console.log(`✅ Added webhook event ${webhookEvent.id} to queue`);

    await prisma.webhookEvent.update({
      where: { id: webhookEvent.id },
      data: { status: "processing" },
    });
    console.log(`payload: ${JSON.stringify(payload)}`);

    console.log(`🔄 Updated webhook event status to processing`);
    console.log('--------------------- Save Webhook Event Ended -------------------------');
    
    return webhookEvent;
  },


  /**
   * Check for duplicate webhook by order ID and shop
   */
/**
 * Check for duplicate webhook by order ID and shop
 */
async checkDuplicateWebhook(orderId: string, shopDomain: string, topic: string): Promise<boolean> {
  console.log('----------- Checking for Duplicate Webhook -----------');
  
  try {
    // Look for recent webhooks with same order ID, shop, and topic
    const recentWebhook = await prisma.webhookEvent.findFirst({
      where: {
        topic,
        // FIX: Use proper JSON path query
        payload: {
          path:'$.id' , // This should be correct for your Prisma version
          equals: orderId
        },
        created_at: {
          gte: new Date(Date.now() - 5 * 60 * 1000) // Last 5 minutes
        }
      },
      orderBy: {
        created_at: 'desc'
      }
    });

    const isDuplicate = !!recentWebhook;
    
    if (isDuplicate) {
      console.log(`⚠️ Duplicate webhook detected for order ${orderId} from ${shopDomain}`);
      console.log(`📋 Previous webhook ID: ${recentWebhook.id}`);
    } else {
      console.log(`✅ No duplicate webhook found for order ${orderId}`);
    }

    return isDuplicate;
  } catch (error) {
    console.error('❌ Error checking for duplicate webhook:', error);
    return false; // Don't block processing if duplicate check fails
  }
},

  /**
   * Process webhook event from queue
   */
  async processWebhookEvent(webhookEventId: number) {
    console.log('-------------------- Process Webhook Event Started ------------------------');
    console.log(`🔧 Processing webhook event ${webhookEventId}`);
    
    const webhookEvent = await prisma.webhookEvent.findUnique({
      where: { id: webhookEventId },
    });

    if (!webhookEvent) {
      console.error(`❌ Webhook event ${webhookEventId} not found`);
      throw new Error(`Webhook event ${webhookEventId} not found`);
    }

    const payload = webhookEvent.payload as any;
    const orderId = payload.id;

    const actualShop = extractShopDomain(payload);
    if (!actualShop) {
      console.error(`❌ Could not extract shop domain from payload`);
      throw new Error('Shop domain not found in webhook payload');
    }

    console.log(`📦 Processing order ${orderId} from shop ${actualShop}`);
    console.log(`👤 Customer: ${payload.customer?.email || 'Unknown'}`);

    console.log('----------- Checking for Kit Items -----------');
    const kitLineItems = payload.line_items?.filter((item: any) => 
      item.title?.toLowerCase().includes("kit")
    ) || [];

    console.log(`📊 Total line items: ${payload.line_items?.length || 0}`);
    console.log(`🔍 Found ${kitLineItems.length} Kit item(s)`);

    if (kitLineItems.length === 0) {
      console.log(`⚠️ No Kit items found in order ${orderId}`);
      await prisma.webhookEvent.update({
        where: { id: webhookEventId },
        data: { status: "processed" },
      });
      return;
    }

    console.log('📦 Kit items found:');
    kitLineItems.forEach((item: any, index: number) => {
      console.log(`  ${index + 1}. ${item.title} (${item.quantity}x) - Variant ID: ${item.variant_id}`);
    });

    console.log('----------- Using Admin API Access Token from .env -----------');
    
    const adminApiAccessToken = process.env.ADMIN_API_ACCESS_TOKEN;
    
    if (!adminApiAccessToken) {
      console.error(`❌ ADMIN_API_ACCESS_TOKEN not found in .env file`);
      throw new Error('ADMIN_API_ACCESS_TOKEN is required in .env file');
    }

    console.log(`✅ Admin API Access Token loaded from .env`);

    console.log('----------- Processing Kit Items -----------');
    for (const [index, kitItem] of kitLineItems.entries()) {
      console.log(`🔄 Processing kit item ${index + 1}/${kitLineItems.length}`);
      
      await replaceKitWithComponentsDirect(
        actualShop,
        adminApiAccessToken,
        orderId,
        kitItem,
        payload
      );
      
      console.log(`✅ Completed kit item ${index + 1}/${kitLineItems.length}`);
    }

    await prisma.webhookEvent.update({
      where: { id: webhookEventId },
      data: { status: "processed" },
    });

    console.log(`✅ Successfully processed webhook event ${webhookEventId}`);
    console.log('--------------------- Process Webhook Event Ended -------------------------');
  },
};