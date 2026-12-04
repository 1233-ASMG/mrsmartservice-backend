import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../../../../common/prisma/prisma.service.js';
import { MP_CURRENCY, normalizeItem, roundMoney, villavicencioShippingPrice } from './payments.utils.js';

export type PricedItem = {
  productId: number | null; // null = envío
  quantity: number;
  unitPrice: number;
  title: string;
};

export type PricedCart = {
  items: PricedItem[];
  mpItems: { id: string; title: string; unit_price: number; quantity: number; currency_id: string }[];
  productsTotal: number;
  shippingTotal: number;
  total: number;
};

/** Cantidad máxima por línea: evita totales absurdos o desbordes. */
const MAX_QTY = 100;
const MAX_LINES = 50;

/**
 * Calcula el carrito con los precios de la BASE DE DATOS.
 * El precio, el descuento y el envío que mande el navegador se ignoran:
 * el cliente solo decide QUÉ producto y CUÁNTAS unidades.
 * Se usa igual para Mercado Pago y para contraentrega.
 */
export async function priceCartFromDb(prisma: PrismaService, itemsIn: any[]): Promise<PricedCart> {
  if (!Array.isArray(itemsIn) || !itemsIn.length) throw new BadRequestException({ error: 'missing_items' });
  if (itemsIn.length > MAX_LINES) throw new BadRequestException({ error: 'too_many_items' });

  const items: PricedItem[] = [];

  for (const raw of itemsIn) {
    const n = normalizeItem(raw);
    if (!Number.isInteger(n.quantity) || n.quantity < 1 || n.quantity > MAX_QTY) {
      throw new BadRequestException({ error: 'bad_quantity' });
    }

    if (n.isShipping) {
      // Un solo cargo de envío por pedido, con el precio del servidor.
      if (items.some((it) => it.productId == null)) continue;
      items.push({ productId: null, quantity: 1, unitPrice: villavicencioShippingPrice(), title: 'Envío' });
      continue;
    }

    if (!Number.isInteger(n.productId) || (n.productId as number) <= 0) {
      throw new BadRequestException({ error: 'bad_item' });
    }
    const productId = n.productId as number;

    const p = await prisma.product.findUnique({
      where: { productId },
      select: { name: true, price: true, discountPercent: true, discountStart: true, discountEnd: true },
    });
    if (!p) throw new BadRequestException({ error: 'product_not_found', productId });

    let price = Number(p.price);
    const discount = Number(p.discountPercent || 0);
    if (discount > 0 && discount < 100) {
      let active = true;
      if (p.discountStart && p.discountEnd) {
        const now = new Date();
        active = now >= new Date(p.discountStart) && now <= new Date(p.discountEnd);
      }
      if (active) price = Math.round(price * (1 - discount / 100));
    }
    price = roundMoney(price);
    if (!Number.isFinite(price) || price <= 0) throw new BadRequestException({ error: 'bad_item' });

    items.push({ productId, quantity: n.quantity, unitPrice: price, title: p.name || 'Producto' });
  }

  if (!items.some((it) => it.productId != null)) throw new BadRequestException({ error: 'missing_items' });

  const productsTotal = roundMoney(
    items.filter((it) => it.productId != null).reduce((acc, it) => acc + it.unitPrice * it.quantity, 0),
  );
  const shippingTotal = roundMoney(
    items.filter((it) => it.productId == null).reduce((acc, it) => acc + it.unitPrice * it.quantity, 0),
  );

  return {
    items,
    mpItems: items.map((it) => ({
      id: it.productId == null ? 'SHIP' : String(it.productId),
      title: it.title,
      unit_price: it.unitPrice,
      quantity: it.quantity,
      currency_id: MP_CURRENCY,
    })),
    productsTotal,
    shippingTotal,
    total: roundMoney(productsTotal + shippingTotal),
  };
}
