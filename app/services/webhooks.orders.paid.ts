// services/webhooks.orders.paid.ts - UPDATED TO USE KIT CLASS
import prisma from "../db.server";
import { kitOrderQueue, kitOrderDLQ } from "../queues/kit-order.queue";
import Kit from "./Kit.class";

export const webhookService = {
  /**
   * ✅ Main processing method - Now using Kit class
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
    const orderId = String(payload.id);

    // Extract shop domain using Kit's static method
    const actualShop = Kit.extractShopDomain(payload);
    if (!actualShop) {
      console.error(`❌ Could not extract shop domain from payload`);
      throw new Error('Shop domain not found in webhook payload');
    }

    console.log(`📦 Processing order ${orderId} from shop ${actualShop}`);
    console.log(`👤 Customer: ${payload.customer?.email || 'Unknown'}`);

    // Duplicate check
    console.log('----------- Duplicate Check Before Kit Processing -----------');
    const isDuplicateOrder = await this.checkDuplicateOrder(orderId, actualShop);
    
    if (isDuplicateOrder) {
      console.log(`🚫 DUPLICATE ORDER: Order ${orderId} already processed`);
      
      await prisma.webhookEvent.update({
        where: { id: webhookEventId },
        data: { 
          status: "processed",
          notes: "Skipped - Duplicate order"
        },
      });
      
      console.log('--------------------- Process Webhook Event Ended (DUPLICATE SKIPPED) -------------------------');
      return;
    }

    // Check for kit items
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

    // Get access token
    console.log('----------- Processing Kit Items -----------');
    const adminApiAccessToken = process.env.ADMIN_API_ACCESS_TOKEN;
    if (!adminApiAccessToken) {
      throw new Error('ADMIN_API_ACCESS_TOKEN is required in .env file');
    }

    // 🎯 Initialize Kit class instance
    const kitService = new Kit(actualShop, adminApiAccessToken);

    // Process each kit item using Kit class
    for (const [index, kitItem] of kitLineItems.entries()) {
      console.log(`📄 Processing kit item ${index + 1}/${kitLineItems.length}`);
      
      try {
        // 🚀 Use Kit class method instead of direct function call
        await kitService.replaceKitWithComponents(orderId, kitItem, payload);
        
        console.log(`✅ Completed kit item ${index + 1}/${kitLineItems.length}`);
      } catch (kitError) {
        console.error(`❌ Failed to process kit item ${index + 1}:`, kitError);
        throw kitError; // Re-throw to trigger retry
      }
    }

    // Mark as processed
    await prisma.webhookEvent.update({
      where: { id: webhookEventId },
      data: { status: "processed" },
    });

    console.log(`✅ Successfully processed webhook event ${webhookEventId}`);
    console.log('--------------------- Process Webhook Event Ended -------------------------');
  },

  /**
   * ✅ DLQ Processing Method - Also using Kit class
   */
  async processDLQWebhookEvent(dlqData: any) {
    console.log('-------------------- DLQ Recovery Started ------------------------');
    console.log(`🔧 Recovering failed job from DLQ`);
    console.log(`📋 Original Job ID: ${dlqData.originalJobId}`);
    console.log(`❌ Original Error: ${dlqData.error}`);
    
    const { originalData } = dlqData;
    const webhookEventId = originalData.webhookEventId;

    try {
      // Check if webhook event exists
      const webhookEvent = await prisma.webhookEvent.findUnique({
        where: { id: webhookEventId },
      });

      if (!webhookEvent) {
        console.error(`❌ Webhook event ${webhookEventId} not found during DLQ recovery`);
        throw new Error(`Webhook event not found for DLQ recovery`);
      }

      const payload = webhookEvent.payload as any;
      const orderId = payload.id;
      
      // Extract shop domain using Kit's static method
      const actualShop = Kit.extractShopDomain(payload);

      console.log(`📄 DLQ Recovery - Order: ${orderId}, Shop: ${actualShop}`);

      // Update status
      await prisma.webhookEvent.update({
        where: { id: webhookEventId },
        data: { 
          status: "processing",
          notes: `DLQ Recovery attempt - Failed at: ${dlqData.failedAt}`
        },
      });

      // Safety checks
      console.log('----------- DLQ Safety Checks -----------');
      
      const isDuplicateOrder = await this.checkDuplicateOrder(orderId, actualShop || '');
      if (isDuplicateOrder) {
        console.log(`⚠️ DLQ: Order ${orderId} was already processed by another worker`);
        await prisma.webhookEvent.update({
          where: { id: webhookEventId },
          data: { 
            status: "processed",
            notes: "DLQ Recovery - Order already processed"
          },
        });
        return;
      }

      // Get kit items
      const kitLineItems = payload.line_items?.filter((item: any) => 
        item.title?.toLowerCase().includes("kit")
      ) || [];

      console.log(`🔎 DLQ Found ${kitLineItems.length} Kit item(s) for recovery`);

      const adminApiAccessToken = process.env.ADMIN_API_ACCESS_TOKEN;
      if (!adminApiAccessToken) {
        throw new Error('ADMIN_API_ACCESS_TOKEN missing during DLQ recovery');
      }

      // 🎯 Initialize Kit class for DLQ recovery
      const kitService = new Kit(actualShop!, adminApiAccessToken);

      // Process each kit item using Kit class
      for (const [index, kitItem] of kitLineItems.entries()) {
        console.log(`📄 DLQ Processing kit item ${index + 1}/${kitLineItems.length}`);
        
        // 🚀 Use Kit class method
        await kitService.replaceKitWithComponents(orderId, kitItem, payload);
        
        console.log(`✅ DLQ Completed kit item ${index + 1}/${kitLineItems.length}`);
      }

      // Mark as processed
      await prisma.webhookEvent.update({
        where: { id: webhookEventId },
        data: { 
          status: "processed",
          notes: "Successfully recovered from DLQ"
        },
      });

      console.log(`✅ DLQ Recovery completed successfully for job ${dlqData.originalJobId}`);
      console.log('--------------------- DLQ Recovery Ended -------------------------');
      
    } catch (recoveryError) {
      console.error(`💀 DLQ Recovery failed:`, recoveryError);
      
      await prisma.webhookEvent.update({
        where: { id: webhookEventId },
        data: { 
          status: "failed",
          notes: `DLQ Recovery failed: ${recoveryError instanceof Error ? recoveryError.message : String(recoveryError)}`
        },
      });
      
      throw recoveryError;
    }
  },

  /**
   * ✅ Duplicate check method
   */
  async checkDuplicateOrder(orderId: string, shopDomain: string): Promise<boolean> {
    const existingOrder = await prisma.kitOrder.findFirst({
      where: { order_id: orderId },
      orderBy: { processed_at: 'desc' }
    });
    return !!existingOrder;
  },

  /**
   * ✅ Save webhook event and queue for processing
   */
  async saveWebhookEvent(topic: string, payload: any) {
    const webhookEvent = await prisma.webhookEvent.create({
      data: { topic, payload, status: "pending" },
    });

    await kitOrderQueue.add("process-order", {
      webhookEventId: webhookEvent.id,
    });

    await prisma.webhookEvent.update({
      where: { id: webhookEvent.id },
      data: { status: "processing" },
    });

    return webhookEvent;
  },
};