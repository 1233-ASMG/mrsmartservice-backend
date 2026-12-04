import { BadRequestException } from '@nestjs/common';
import { priceCartFromDb } from '../../../src/modules/payments/application/utils/price-items.js';

const prismaWith = (product: any) => ({ product: { findUnique: async () => product } }) as any;

describe('priceCartFromDb', () => {
  it('uses the DB price and ignores the price sent by the client', async () => {
    const cart = await priceCartFromDb(prismaWith({ name: 'Cel', price: 100000 }), [
      { product_id: 1, unit_price: 1, quantity: 2 },
    ]);
    expect(cart.total).toBe(200000);
    expect(cart.items[0].unitPrice).toBe(100000);
  });

  it('applies an active discount from the DB', async () => {
    const cart = await priceCartFromDb(prismaWith({ name: 'Cel', price: 1000, discountPercent: 10 }), [
      { product_id: 1, quantity: 1 },
    ]);
    expect(cart.total).toBe(900);
  });

  it('adds shipping once with the server price', async () => {
    process.env.SHIPPING_VILLAVICENCIO_COP = '7000';
    const cart = await priceCartFromDb(prismaWith({ name: 'Cel', price: 1000 }), [
      { product_id: 1, quantity: 1 },
      { id: 'SHIP', unit_price: -999999, quantity: 5 },
      { id: 'SHIP', quantity: 1 },
    ]);
    expect(cart.shippingTotal).toBe(7000);
    expect(cart.total).toBe(8000);
  });

  it.each([
    [[]],
    [[{ product_id: 1, quantity: -1 }]],
    [[{ product_id: 1, quantity: 1000 }]],
    [[{ product_id: 'abc', quantity: 1 }]],
    [[{ id: 'SHIP', quantity: 1 }]],
  ])('rejects invalid carts %#', async (items) => {
    await expect(priceCartFromDb(prismaWith({ name: 'X', price: 10 }), items as any)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects unknown products', async () => {
    await expect(priceCartFromDb(prismaWith(null), [{ product_id: 5, quantity: 1 }])).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
