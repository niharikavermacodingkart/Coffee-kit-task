// services/logic/saveKitOrderRecord.logic.ts
import prisma from '../../db.server';

/**
 * Save kit order record to database
 */
export async function saveKitOrderRecord(
  orderId: string,
  kitItem: any,
  payload: any,
  bestCombination: any[],
  kitQuantity: number,
  totalQuantity: number
): Promise<void> {
  if (bestCombination.length > 0) {
    const kitOrderData = {
      order_id: orderId.toString(),
      added_variant_id: bestCombination[0].variantId,
      customer_email: payload.customer?.email || "unknown@example.com",
      quantity: totalQuantity,
      ordered_at: new Date(payload.created_at),
      notes: `Replaced ${kitQuantity}x ${kitItem.title} with ${bestCombination.map(c => `${c.quantity}x ${c.variantTitle}`).join(', ')}`,
    };
    
    await prisma.kitOrder.create({
      data: kitOrderData,
    });
    
    console.log(`✅ Kit order record saved`);
  }
}