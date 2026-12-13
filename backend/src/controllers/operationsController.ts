import { notify } from '../realtime/notify.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { parse } from '../middleware/validate.js';
import { adminService } from '../services/adminService.js';
import { inventoryService } from '../services/inventoryService.js';
import { procurementService } from '../services/procurementService.js';
import { idParam, pagination } from '../validators/common.js';
import {
  adjustmentSchema,
  auditListQuery,
  batchListQuery,
  customerListQuery,
  expenseListQuery,
  expenseSchema,
  harvestSchema,
  inventoryListQuery,
  procurementListQuery,
  procurementOrderSchema,
  reportRangeQuery,
  staffCreateSchema,
  staffUpdateSchema,
  supplierPaymentSchema,
  supplierSchema,
  thresholdSchema,
  transactionListQuery,
  userStatusSchema,
  wholesaleApplicationsQuery,
  wholesaleReviewSchema,
} from '../validators/operationsValidators.js';

const supplierQuery = z.object({
  search: z.string().trim().max(100).optional(),
  activeOnly: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});
const harvestQuery = pagination.extend({ productId: z.coerce.number().int().positive().optional() });

export const inventoryController = {
  async list(req: Request, res: Response) {
    res.json(await inventoryService.list(parse(inventoryListQuery, req.query)));
  },
  async batches(req: Request, res: Response) {
    res.json(await inventoryService.batches(parse(batchListQuery, req.query)));
  },
  async transactions(req: Request, res: Response) {
    res.json(await inventoryService.transactions(parse(transactionListQuery, req.query)));
  },
  async adjust(req: Request, res: Response) {
    const input = parse(adjustmentSchema, req.body);
    const data = await inventoryService.adjust(input, req);
    void notify.lowStock([input.productId]);
    res.status(201).json({ data });
  },
  async setThreshold(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { lowStockThreshold } = parse(thresholdSchema, req.body);
    await inventoryService.setThreshold(id, lowStockThreshold, req);
    res.json({ data: { productId: id, lowStockThreshold } });
  },
};

export const procurementController = {
  async listSuppliers(req: Request, res: Response) {
    const q = parse(supplierQuery, req.query);
    res.json({ data: await procurementService.listSuppliers(q.search, q.activeOnly) });
  },
  async getSupplier(req: Request, res: Response) {
    res.json({ data: await procurementService.getSupplier(parse(idParam, req.params).id) });
  },
  async createSupplier(req: Request, res: Response) {
    res.status(201).json({ data: await procurementService.createSupplier(parse(supplierSchema, req.body), req) });
  },
  async updateSupplier(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await procurementService.updateSupplier(id, parse(supplierSchema, req.body), req) });
  },
  async listOrders(req: Request, res: Response) {
    res.json(await procurementService.listOrders(parse(procurementListQuery, req.query)));
  },
  async getOrder(req: Request, res: Response) {
    res.json({ data: await procurementService.getOrder(parse(idParam, req.params).id) });
  },
  async createOrder(req: Request, res: Response) {
    res.status(201).json({ data: await procurementService.createOrder(parse(procurementOrderSchema, req.body), req) });
  },
  async receiveOrder(req: Request, res: Response) {
    res.json({ data: await procurementService.receiveOrder(parse(idParam, req.params).id, req) });
  },
  async cancelOrder(req: Request, res: Response) {
    res.json({ data: await procurementService.cancelOrder(parse(idParam, req.params).id, req) });
  },
  async recordPayment(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.status(201).json({ data: await procurementService.recordPayment(id, parse(supplierPaymentSchema, req.body), req) });
  },
  async listHarvests(req: Request, res: Response) {
    res.json(await procurementService.listHarvests(parse(harvestQuery, req.query)));
  },
  async recordHarvest(req: Request, res: Response) {
    res.status(201).json({ data: await procurementService.recordHarvest(parse(harvestSchema, req.body), req) });
  },
};

export const adminController = {
  async dashboard(_req: Request, res: Response) {
    res.json(await adminService.dashboard());
  },
  async salesReport(req: Request, res: Response) {
    res.json(await adminService.salesReport(parse(reportRangeQuery, req.query)));
  },
  async productReport(req: Request, res: Response) {
    res.json(await adminService.productSalesReport(parse(reportRangeQuery, req.query)));
  },
  async inventoryReport(_req: Request, res: Response) {
    res.json(await adminService.inventoryReport());
  },
  async procurementReport(req: Request, res: Response) {
    res.json(await adminService.procurementReport(parse(reportRangeQuery, req.query)));
  },
  async codReport(req: Request, res: Response) {
    res.json(await adminService.codReport(parse(reportRangeQuery, req.query)));
  },
  async wholesaleReport(req: Request, res: Response) {
    res.json(await adminService.wholesaleReport(parse(reportRangeQuery, req.query)));
  },
  async expenseReport(req: Request, res: Response) {
    res.json(await adminService.expenseReport(parse(reportRangeQuery, req.query)));
  },
  async listCustomers(req: Request, res: Response) {
    res.json(await adminService.listCustomers(parse(customerListQuery, req.query)));
  },
  async getCustomer(req: Request, res: Response) {
    res.json({ data: await adminService.getCustomer(parse(idParam, req.params).id) });
  },
  async setCustomerStatus(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    const { status } = parse(userStatusSchema, req.body);
    res.json({ data: await adminService.setCustomerStatus(id, status, req) });
  },
  async wholesaleApplications(req: Request, res: Response) {
    res.json(await adminService.wholesaleApplications(parse(wholesaleApplicationsQuery, req.query)));
  },
  async reviewWholesale(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await adminService.reviewWholesale(id, parse(wholesaleReviewSchema, req.body), req) });
  },
  async roles(_req: Request, res: Response) {
    res.json({ data: await adminService.roles() });
  },
  async listStaff(_req: Request, res: Response) {
    res.json({ data: await adminService.listStaff() });
  },
  async createStaff(req: Request, res: Response) {
    res.status(201).json({ data: await adminService.createStaff(parse(staffCreateSchema, req.body), req) });
  },
  async updateStaff(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await adminService.updateStaff(id, parse(staffUpdateSchema, req.body), req) });
  },
  async listExpenses(req: Request, res: Response) {
    res.json(await adminService.listExpenses(parse(expenseListQuery, req.query)));
  },
  async createExpense(req: Request, res: Response) {
    res.status(201).json({ data: await adminService.createExpense(parse(expenseSchema, req.body), req) });
  },
  async deleteExpense(req: Request, res: Response) {
    await adminService.deleteExpense(parse(idParam, req.params).id, req);
    res.status(204).end();
  },
  async auditLogs(req: Request, res: Response) {
    res.json(await adminService.auditLogs(parse(auditListQuery, req.query)));
  },
};
