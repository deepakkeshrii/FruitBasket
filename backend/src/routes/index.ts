import { Router } from 'express';
import { PERMISSIONS as P } from '../config/rbac.js';
import { authController } from '../controllers/authController.js';
import { catalogController } from '../controllers/catalogController.js';
import { cartController, deliveryController, orderController } from '../controllers/orderController.js';
import { adminController, inventoryController, procurementController } from '../controllers/operationsController.js';
import { eventsController } from '../controllers/eventsController.js';
import { reviewController } from '../controllers/reviewController.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { csrfTokenHandler } from '../middleware/csrf.js';
import { authLimiter, writeLimiter } from '../middleware/rateLimit.js';
import { imageUpload } from '../middleware/upload.js';

export const apiRouter = Router();

// ------------------------------------------------------------------ health & auth
apiRouter.get('/health', (_req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));
apiRouter.get('/auth/csrf', csrfTokenHandler);
apiRouter.post('/auth/register', authLimiter, authController.register);
apiRouter.post('/auth/register/wholesale', authLimiter, authController.registerWholesale);
apiRouter.post('/auth/login', authLimiter, authController.login);
apiRouter.post('/auth/logout', authController.logout);
apiRouter.get('/auth/me', requireAuth, authController.me);

// Live updates (Server-Sent Events)
apiRouter.get('/events', requireAuth, eventsController.stream);
apiRouter.put('/auth/password', requireAuth, authLimiter, authController.changePassword);

// ------------------------------------------------------------------ customer account
apiRouter.put('/account/profile', requireAuth, authController.updateProfile);
apiRouter.get('/account/addresses', requireAuth, authController.listAddresses);
apiRouter.post('/account/addresses', requireAuth, authController.createAddress);
apiRouter.put('/account/addresses/:id', requireAuth, authController.updateAddress);
apiRouter.delete('/account/addresses/:id', requireAuth, authController.deleteAddress);

// ------------------------------------------------------------------ catalogue (public reads)
apiRouter.get('/home', catalogController.home);
apiRouter.get('/categories', catalogController.listCategories);
apiRouter.post('/categories', requirePermission(P.CATEGORIES_MANAGE), catalogController.createCategory);
apiRouter.put('/categories/:id', requirePermission(P.CATEGORIES_MANAGE), catalogController.updateCategory);
apiRouter.delete('/categories/:id', requirePermission(P.CATEGORIES_MANAGE), catalogController.deleteCategory);

apiRouter.get('/products', catalogController.listProducts);
apiRouter.get('/products/:idOrSlug', catalogController.getProduct);
apiRouter.get('/products/:idOrSlug/related', catalogController.relatedProducts);

// Reviews: reading is public, writing needs a login and a delivered purchase (checked in the service)
apiRouter.get('/products/:idOrSlug/reviews', reviewController.listPublic);
apiRouter.get('/products/:idOrSlug/reviews/mine', requireAuth, reviewController.mine);
apiRouter.post('/products/:idOrSlug/reviews', requireAuth, writeLimiter, reviewController.create);
apiRouter.put('/reviews/:id', requireAuth, writeLimiter, reviewController.update);
apiRouter.delete('/reviews/:id', requireAuth, reviewController.remove);
apiRouter.get('/account/reviews', requireAuth, reviewController.listMine);
apiRouter.get('/orders/:id/reviewable', requireAuth, reviewController.reviewableForOrder);
apiRouter.get('/admin/reviews', requirePermission(P.REVIEWS_MANAGE), reviewController.adminList);
apiRouter.patch('/admin/reviews/:id', requirePermission(P.REVIEWS_MANAGE), reviewController.moderate);
apiRouter.put('/admin/reviews/:id/reply', requirePermission(P.REVIEWS_MANAGE), reviewController.reply);
apiRouter.post('/products', requirePermission(P.PRODUCTS_MANAGE), catalogController.createProduct);
apiRouter.put('/products/:id', requirePermission(P.PRODUCTS_MANAGE), catalogController.updateProduct);
apiRouter.delete('/products/:id', requirePermission(P.PRODUCTS_MANAGE), catalogController.deleteProduct);
apiRouter.post(
  '/products/:id/images',
  requirePermission(P.PRODUCTS_MANAGE),
  imageUpload.array('images', 6),
  catalogController.uploadImages,
);
apiRouter.patch('/products/:id/images/primary', requirePermission(P.PRODUCTS_MANAGE), catalogController.setPrimaryImage);
apiRouter.delete('/products/:id/images/:imageId', requirePermission(P.PRODUCTS_MANAGE), catalogController.deleteImage);

apiRouter.post('/newsletter', writeLimiter, catalogController.subscribe);

// ------------------------------------------------------------------ cart
apiRouter.get('/cart', requireAuth, cartController.get);
apiRouter.post('/cart/items', requireAuth, cartController.add);
apiRouter.put('/cart/items/:id', requireAuth, cartController.update);
apiRouter.delete('/cart/items/:id', requireAuth, cartController.remove);
apiRouter.delete('/cart', requireAuth, cartController.clear);
apiRouter.post('/cart/merge', requireAuth, cartController.merge);

// ------------------------------------------------------------------ orders
apiRouter.post('/orders', requireAuth, writeLimiter, orderController.place);
apiRouter.get('/orders', requireAuth, orderController.listMine);
apiRouter.get('/orders/:id', requireAuth, orderController.get);
apiRouter.post('/orders/:id/cancel', requireAuth, orderController.cancel);
apiRouter.post('/orders/:id/returns', requireAuth, writeLimiter, orderController.requestReturn);
apiRouter.patch('/orders/:id/status', requirePermission(P.ORDERS_MANAGE), orderController.updateStatus);
apiRouter.post('/orders/:id/assign', requirePermission(P.ORDERS_ASSIGN), orderController.assignDelivery);
apiRouter.patch('/orders/:id/payment', requirePermission(P.PAYMENTS_MANAGE), orderController.updatePayment);

apiRouter.get('/returns', requirePermission(P.RETURNS_MANAGE), orderController.listReturns);
apiRouter.patch('/returns/:id', requirePermission(P.RETURNS_MANAGE), orderController.processReturn);

// ------------------------------------------------------------------ delivery
apiRouter.get('/delivery/staff', requirePermission(P.ORDERS_ASSIGN), deliveryController.staff);
apiRouter.get('/delivery/assignments', requirePermission(P.DELIVERY_PERFORM), deliveryController.myAssignments);
apiRouter.post('/delivery/assignments/:id/start', requirePermission(P.DELIVERY_PERFORM), deliveryController.start);
apiRouter.post('/delivery/assignments/:id/complete', requirePermission(P.DELIVERY_PERFORM), deliveryController.complete);

// ------------------------------------------------------------------ inventory & orchard
apiRouter.get('/inventory', requirePermission(P.INVENTORY_VIEW), inventoryController.list);
apiRouter.get('/inventory/batches', requirePermission(P.INVENTORY_VIEW), inventoryController.batches);
apiRouter.get('/inventory/transactions', requirePermission(P.INVENTORY_VIEW), inventoryController.transactions);
apiRouter.post('/inventory/adjustments', requirePermission(P.INVENTORY_MANAGE), inventoryController.adjust);
apiRouter.put('/inventory/:id/threshold', requirePermission(P.INVENTORY_MANAGE), inventoryController.setThreshold);

apiRouter.get('/orchard/harvests', requirePermission(P.ORCHARD_MANAGE, P.INVENTORY_VIEW), procurementController.listHarvests);
apiRouter.post('/orchard/harvests', requirePermission(P.ORCHARD_MANAGE), procurementController.recordHarvest);

// ------------------------------------------------------------------ suppliers & procurement
apiRouter.get('/suppliers', requirePermission(P.SUPPLIERS_MANAGE, P.PROCUREMENT_VIEW), procurementController.listSuppliers);
apiRouter.get('/suppliers/:id', requirePermission(P.SUPPLIERS_MANAGE, P.PROCUREMENT_VIEW), procurementController.getSupplier);
apiRouter.post('/suppliers', requirePermission(P.SUPPLIERS_MANAGE), procurementController.createSupplier);
apiRouter.put('/suppliers/:id', requirePermission(P.SUPPLIERS_MANAGE), procurementController.updateSupplier);

apiRouter.get('/procurement/orders', requirePermission(P.PROCUREMENT_VIEW), procurementController.listOrders);
apiRouter.get('/procurement/orders/:id', requirePermission(P.PROCUREMENT_VIEW), procurementController.getOrder);
apiRouter.post('/procurement/orders', requirePermission(P.PROCUREMENT_MANAGE), procurementController.createOrder);
apiRouter.post('/procurement/orders/:id/receive', requirePermission(P.PROCUREMENT_MANAGE), procurementController.receiveOrder);
apiRouter.post('/procurement/orders/:id/cancel', requirePermission(P.PROCUREMENT_MANAGE), procurementController.cancelOrder);
apiRouter.post('/procurement/orders/:id/payments', requirePermission(P.SUPPLIER_PAYMENTS_MANAGE), procurementController.recordPayment);

// ------------------------------------------------------------------ wholesale administration
apiRouter.get('/wholesale/applications', requirePermission(P.WHOLESALE_MANAGE), adminController.wholesaleApplications);
apiRouter.patch('/wholesale/applications/:id', requirePermission(P.WHOLESALE_MANAGE), adminController.reviewWholesale);
apiRouter.get('/wholesale/pricing/:id', requirePermission(P.WHOLESALE_MANAGE, P.PRODUCTS_MANAGE), catalogController.getWholesalePricing);
apiRouter.put('/wholesale/pricing/:id', requirePermission(P.WHOLESALE_MANAGE), catalogController.setWholesalePricing);

// ------------------------------------------------------------------ admin
apiRouter.get('/admin/dashboard', requirePermission(P.DASHBOARD_VIEW), adminController.dashboard);
apiRouter.get('/admin/products', requirePermission(P.PRODUCTS_MANAGE, P.INVENTORY_VIEW, P.WHOLESALE_MANAGE), catalogController.adminListProducts);
apiRouter.get('/admin/orders', requirePermission(P.ORDERS_VIEW), orderController.adminList);
apiRouter.get('/admin/customers', requirePermission(P.CUSTOMERS_VIEW), adminController.listCustomers);
apiRouter.get('/admin/customers/:id', requirePermission(P.CUSTOMERS_VIEW), adminController.getCustomer);
apiRouter.patch('/admin/customers/:id/status', requirePermission(P.CUSTOMERS_MANAGE), adminController.setCustomerStatus);
apiRouter.get('/admin/roles', requirePermission(P.STAFF_MANAGE), adminController.roles);
apiRouter.get('/admin/staff', requirePermission(P.STAFF_MANAGE), adminController.listStaff);
apiRouter.post('/admin/staff', requirePermission(P.STAFF_MANAGE), adminController.createStaff);
apiRouter.patch('/admin/staff/:id', requirePermission(P.STAFF_MANAGE), adminController.updateStaff);
apiRouter.get('/admin/audit-logs', requirePermission(P.AUDIT_VIEW), adminController.auditLogs);

apiRouter.get('/expenses', requirePermission(P.EXPENSES_MANAGE), adminController.listExpenses);
apiRouter.post('/expenses', requirePermission(P.EXPENSES_MANAGE), adminController.createExpense);
apiRouter.delete('/expenses/:id', requirePermission(P.EXPENSES_MANAGE), adminController.deleteExpense);

apiRouter.get('/admin/reports/sales', requirePermission(P.REPORTS_VIEW), adminController.salesReport);
apiRouter.get('/admin/reports/products', requirePermission(P.REPORTS_VIEW), adminController.productReport);
apiRouter.get('/admin/reports/inventory', requirePermission(P.REPORTS_VIEW, P.INVENTORY_VIEW), adminController.inventoryReport);
apiRouter.get('/admin/reports/procurement', requirePermission(P.REPORTS_VIEW, P.PROCUREMENT_VIEW), adminController.procurementReport);
apiRouter.get('/admin/reports/cod', requirePermission(P.REPORTS_VIEW, P.PAYMENTS_VIEW), adminController.codReport);
apiRouter.get('/admin/reports/wholesale', requirePermission(P.REPORTS_VIEW, P.WHOLESALE_MANAGE), adminController.wholesaleReport);
apiRouter.get('/admin/reports/expenses', requirePermission(P.REPORTS_VIEW, P.EXPENSES_MANAGE), adminController.expenseReport);
