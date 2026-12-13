/**
 * Role-based access control definitions. Seeded into roles / permissions / role_permissions
 * and enforced by `requirePermission` middleware on every protected route.
 */
export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard.view',
  PRODUCTS_MANAGE: 'products.manage',
  CATEGORIES_MANAGE: 'categories.manage',
  INVENTORY_VIEW: 'inventory.view',
  INVENTORY_MANAGE: 'inventory.manage',
  ORCHARD_MANAGE: 'orchard.manage',
  PROCUREMENT_VIEW: 'procurement.view',
  PROCUREMENT_MANAGE: 'procurement.manage',
  SUPPLIERS_MANAGE: 'suppliers.manage',
  SUPPLIER_PAYMENTS_MANAGE: 'supplier_payments.manage',
  ORDERS_VIEW: 'orders.view',
  ORDERS_MANAGE: 'orders.manage',
  ORDERS_ASSIGN: 'orders.assign',
  RETURNS_MANAGE: 'returns.manage',
  PAYMENTS_VIEW: 'payments.view',
  PAYMENTS_MANAGE: 'payments.manage',
  DELIVERY_PERFORM: 'delivery.perform',
  CUSTOMERS_VIEW: 'customers.view',
  CUSTOMERS_MANAGE: 'customers.manage',
  WHOLESALE_MANAGE: 'wholesale.manage',
  REPORTS_VIEW: 'reports.view',
  EXPENSES_MANAGE: 'expenses.manage',
  STAFF_MANAGE: 'staff.manage',
  AUDIT_VIEW: 'audit.view',
  REVIEWS_MANAGE: 'reviews.manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_DESCRIPTIONS: Record<Permission, string> = {
  'dashboard.view': 'View the admin dashboard overview',
  'products.manage': 'Create, edit, deactivate products and images',
  'categories.manage': 'Create and edit product categories',
  'inventory.view': 'View stock levels, batches and stock history',
  'inventory.manage': 'Adjust stock and thresholds',
  'orchard.manage': 'Record orchard harvest batches',
  'procurement.view': 'View purchase orders',
  'procurement.manage': 'Create, receive and cancel purchase orders',
  'suppliers.manage': 'Create and edit suppliers',
  'supplier_payments.manage': 'Record payments to suppliers',
  'orders.view': 'View all customer orders',
  'orders.manage': 'Update order status and cancel orders',
  'orders.assign': 'Assign delivery staff to orders',
  'returns.manage': 'Approve, reject and complete returns',
  'payments.view': 'View payment records',
  'payments.manage': 'Update payment records (refunds)',
  'delivery.perform': 'Perform deliveries and record COD collection',
  'customers.view': 'View customers and their orders',
  'customers.manage': 'Suspend or reactivate customer accounts',
  'wholesale.manage': 'Approve wholesale accounts and manage wholesale pricing',
  'reports.view': 'View sales, inventory, procurement and COD reports',
  'expenses.manage': 'Record and view business expenses',
  'staff.manage': 'Create staff accounts and assign roles',
  'audit.view': 'View the audit log',
  'reviews.manage': 'Approve or reject product reviews and reply to customers',
};

export const ROLES = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  ORCHARD_MANAGER: 'orchard_manager',
  INVENTORY_MANAGER: 'inventory_manager',
  PROCUREMENT_MANAGER: 'procurement_manager',
  WHOLESALE_MANAGER: 'wholesale_manager',
  RETAIL_STAFF: 'retail_staff',
  DELIVERY_STAFF: 'delivery_staff',
  ACCOUNTANT: 'accountant',
  RETAIL_CUSTOMER: 'retail_customer',
  WHOLESALE_CUSTOMER: 'wholesale_customer',
} as const;

export type RoleCode = (typeof ROLES)[keyof typeof ROLES];

const P = PERMISSIONS;
const ALL = Object.values(PERMISSIONS);

export const ROLE_DEFINITIONS: Record<
  RoleCode,
  { name: string; description: string; isStaff: boolean; permissions: Permission[] }
> = {
  super_admin: {
    name: 'Super Admin',
    description: 'Full access, including staff and role management',
    isStaff: true,
    permissions: ALL,
  },
  admin: {
    name: 'Admin',
    description: 'Runs day-to-day operations across all modules',
    isStaff: true,
    permissions: ALL.filter((p) => p !== P.STAFF_MANAGE),
  },
  orchard_manager: {
    name: 'Orchard Manager',
    description: 'Records orchard harvests and monitors apple stock',
    isStaff: true,
    permissions: [P.DASHBOARD_VIEW, P.ORCHARD_MANAGE, P.INVENTORY_VIEW],
  },
  inventory_manager: {
    name: 'Inventory Manager',
    description: 'Manages products, stock levels and adjustments',
    isStaff: true,
    permissions: [
      P.DASHBOARD_VIEW, P.INVENTORY_VIEW, P.INVENTORY_MANAGE, P.PRODUCTS_MANAGE,
      P.CATEGORIES_MANAGE, P.PROCUREMENT_VIEW,
    ],
  },
  procurement_manager: {
    name: 'Procurement Manager',
    description: 'Manages suppliers and purchase orders',
    isStaff: true,
    permissions: [P.DASHBOARD_VIEW, P.PROCUREMENT_VIEW, P.PROCUREMENT_MANAGE, P.SUPPLIERS_MANAGE, P.INVENTORY_VIEW],
  },
  wholesale_manager: {
    name: 'Wholesale Manager',
    description: 'Approves wholesale buyers, sets wholesale pricing and handles wholesale orders',
    isStaff: true,
    permissions: [
      P.DASHBOARD_VIEW, P.WHOLESALE_MANAGE, P.CUSTOMERS_VIEW, P.ORDERS_VIEW, P.ORDERS_MANAGE,
      P.ORDERS_ASSIGN, P.INVENTORY_VIEW,
    ],
  },
  retail_staff: {
    name: 'Retail Staff',
    description: 'Processes retail orders, assigns deliveries and handles returns',
    isStaff: true,
    permissions: [
      P.DASHBOARD_VIEW, P.ORDERS_VIEW, P.ORDERS_MANAGE, P.ORDERS_ASSIGN, P.RETURNS_MANAGE,
      P.CUSTOMERS_VIEW, P.INVENTORY_VIEW, P.REVIEWS_MANAGE,
    ],
  },
  delivery_staff: {
    name: 'Delivery Staff',
    description: 'Delivers orders and records cash-on-delivery collection',
    isStaff: true,
    permissions: [P.DELIVERY_PERFORM],
  },
  accountant: {
    name: 'Accountant',
    description: 'Tracks payments, COD collection, supplier payments, expenses and reports',
    isStaff: true,
    permissions: [
      P.DASHBOARD_VIEW, P.REPORTS_VIEW, P.PAYMENTS_VIEW, P.PAYMENTS_MANAGE, P.EXPENSES_MANAGE,
      P.PROCUREMENT_VIEW, P.SUPPLIER_PAYMENTS_MANAGE, P.ORDERS_VIEW,
    ],
  },
  retail_customer: {
    name: 'Retail Customer',
    description: 'Shops retail products',
    isStaff: false,
    permissions: [],
  },
  wholesale_customer: {
    name: 'Wholesale Customer',
    description: 'Buys orchard apples in bulk at wholesale prices once approved',
    isStaff: false,
    permissions: [],
  },
};

export const STAFF_ROLE_CODES = (Object.keys(ROLE_DEFINITIONS) as RoleCode[]).filter(
  (r) => ROLE_DEFINITIONS[r].isStaff,
);
