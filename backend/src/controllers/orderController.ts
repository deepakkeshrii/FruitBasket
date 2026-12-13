import type { Request, Response } from 'express';
import { z } from 'zod';
import { parse } from '../middleware/validate.js';
import { cartService } from '../services/cartService.js';
import { orderService } from '../services/orderService.js';
import { idParam } from '../validators/common.js';
import {
  assignDeliverySchema,
  cancelSchema,
  cartItemSchema,
  cartMergeSchema,
  cartUpdateSchema,
  checkoutSchema,
  completeDeliverySchema,
  deliveryListQuery,
  idempotencyKeySchema,
  orderListQuery,
  returnListQuery,
  returnProcessSchema,
  returnRequestSchema,
  statusUpdateSchema,
} from '../validators/orderValidators.js';

const paymentUpdateSchema = z.object({
  status: z.enum(['collected', 'failed', 'refunded']),
  amount: z.coerce.number().positive().optional(),
  notes: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
});

export const cartController = {
  async get(req: Request, res: Response) {
    res.json({ data: await cartService.get(req.auth!) });
  },
  async add(req: Request, res: Response) {
    const { productId, quantity } = parse(cartItemSchema, req.body);
    res.status(201).json({ data: await cartService.addItem(req.auth!, productId, quantity) });
  },
  async update(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { quantity } = parse(cartUpdateSchema, req.body);
    res.json({ data: await cartService.updateItem(req.auth!, id, quantity) });
  },
  async remove(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await cartService.removeItem(req.auth!, id) });
  },
  async clear(req: Request, res: Response) {
    res.json({ data: await cartService.clear(req.auth!) });
  },
  async merge(req: Request, res: Response) {
    const { items } = parse(cartMergeSchema, req.body);
    const result = await cartService.merge(req.auth!, items);
    res.json({ data: result.cart, skipped: result.skipped });
  },
};

export const orderController = {
  async place(req: Request, res: Response) {
    const key = parse(idempotencyKeySchema, req.get('idempotency-key'));
    const input = parse(checkoutSchema, req.body);
    const { order, duplicate } = await orderService.placeOrder(req.auth!, input, key);
    res.status(duplicate ? 200 : 201).json({ data: order, duplicate });
  },
  async listMine(req: Request, res: Response) {
    res.json(await orderService.listMine(req.auth!, parse(orderListQuery, req.query)));
  },
  async get(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await orderService.getForUser(id, req.auth!) });
  },
  async cancel(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { reason } = parse(cancelSchema, req.body);
    res.json({ data: await orderService.cancel(id, reason, req) });
  },
  async updateStatus(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { status, note } = parse(statusUpdateSchema, req.body);
    res.json({ data: await orderService.updateStatus(id, status, note, req) });
  },
  async assignDelivery(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { deliveryStaffId, notes } = parse(assignDeliverySchema, req.body);
    res.json({ data: await orderService.assignDelivery(id, deliveryStaffId, notes, req) });
  },
  async requestReturn(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { reason } = parse(returnRequestSchema, req.body);
    res.status(201).json({ data: await orderService.requestReturn(id, reason, req) });
  },
  async adminList(req: Request, res: Response) {
    res.json(await orderService.listAll(parse(orderListQuery, req.query)));
  },
  async updatePayment(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { status, amount, notes } = parse(paymentUpdateSchema, req.body);
    res.json({ data: await orderService.updatePayment(id, status, notes, amount, req) });
  },
  async listReturns(req: Request, res: Response) {
    res.json(await orderService.listReturns(parse(returnListQuery, req.query)));
  },
  async processReturn(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json(await orderService.processReturn(id, parse(returnProcessSchema, req.body), req));
  },
};

export const deliveryController = {
  async staff(_req: Request, res: Response) {
    res.json({ data: await orderService.deliveryStaff() });
  },
  async myAssignments(req: Request, res: Response) {
    const { status } = parse(deliveryListQuery, req.query);
    res.json({ data: await orderService.myAssignments(req.auth!, status) });
  },
  async start(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json(await orderService.startDelivery(id, req));
  },
  async complete(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json(await orderService.completeDelivery(id, parse(completeDeliverySchema, req.body), req));
  },
};
