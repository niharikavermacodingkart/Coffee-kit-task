// services/webhooks.orders.paid.ts - SENIOR DEVELOPER REFACTORED VERSION
import prisma from "../db.server";
import { kitOrderQueue } from "../queues/kit-order.queue";
import { extractShopDomain } from "./logic/extractShopDomain.logic";
import { replaceKitWithComponentsDirect } from "./logic/replaceKitWithComponentsDirect.logic";

export const webhookService = {
  /**
   * ✅ FIXED: Check for duplicate ORDER in kitOrder table
   * This prevents duplicate KIT ORDERS from being processed
   */
  async checkDuplicateOrder(orderId: string, shopDomain: string): Promise<boolean> {
    console.log('----------- Checking for Duplicate Order in kitOrder Table -----------');
    console.log(`🔍 Checking order: ${orderId} from shop: ${shopDomain}`);
    
    try {
      const existingOrder = await prisma.kitOrder.findFirst({
        where: {
          order_id: orderId,
        },
        orderBy: {
          processed_at: 'desc'
        }
      });

      const isDuplicate = !!existingOrder;
      
      if (isDuplicate) {
        console.log(`⚠️ DUPLICATE ORDER DETECTED!`);
        console.log(`📋 Order ${orderId} already exists in kitOrder table`);
        console.log(`🆔 Existing kitOrder ID: ${existingOrder.id}`);
        console.log(`📅 First processed at: ${existingOrder.processed_at}`);
      } else {
        console.log(`✅ No duplicate order found - safe to process`);
      }

      return isDuplicate;
    } catch (error) {
      console.error('❌ Error checking for duplicate order:', error);
      return false;
    }
  },

  /**
   * ✅ FIXED: ALWAYS save webhook event, but check duplicate BEFORE kit processing
   * Webhook har hal mein save hoga, duplicate check sirf kit order ke liye
   */
  async saveWebhookEvent(topic: string, payload: any) {
    console.log('-------------------- Save Webhook Event Started ------------------------');
    console.log(`🔥 Topic: ${topic}`);
    
    const shopDomain = payload.shop_domain || payload.customer?.default_address?.shop;
    const orderId = payload.id;
    
    console.log(`🏪 Shop: ${shopDomain}`);
    console.log(`🆔 Order ID: ${orderId}`);

    // ✅ CRITICAL FIX: ALWAYS save webhook event first
    console.log(`💾 ALWAYS saving webhook event regardless of duplicate check`);
    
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

    console.log(`🔄 Updated webhook event status to processing`);
    console.log('--------------------- Save Webhook Event Ended -------------------------');
    
    return webhookEvent;
  },

  /**
   * Process webhook event from queue - DUPLICATE CHECK MOVED HERE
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

    // ✅ CRITICAL FIX: DUPLICATE CHECK MOVED HERE - Before kit processing
    console.log('----------- Duplicate Check Before Kit Processing -----------');
    const isDuplicateOrder = await this.checkDuplicateOrder(orderId, actualShop);
    
    if (isDuplicateOrder) {
      console.log(`🚫 DUPLICATE ORDER: Order ${orderId} already processed in kitOrder table`);
      console.log(`⏭️  Skipping kit processing to avoid duplicate`);
      
      await prisma.webhookEvent.update({
        where: { id: webhookEventId },
        data: { 
          status: "processed", // Mark as processed since we handled it
          // Optional: Add note about duplicate
        },
      });
      
      console.log('--------------------- Process Webhook Event Ended (DUPLICATE SKIPPED) -------------------------');
      return;
    }

    console.log('----------- Checking for Kit Items -----------');
    const kitLineItems = payload.line_items?.filter((item: any) => 
      item.title?.toLowerCase().includes("kit")
    ) || [];

    console.log(`📊 Total line items: ${payload.line_items?.length || 0}`);
    console.log(`🔎 Found ${kitLineItems.length} Kit item(s)`);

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