-- FruitBasket initial schema
-- Compatible with MariaDB 10.4+ (XAMPP) and MySQL 8.0+. InnoDB, utf8mb4.
-- Money: DECIMAL(12,2). Quantities: DECIMAL(12,3) (supports fractional kg).

-- ---------------------------------------------------------------------------
-- Identity, roles and permissions
-- ---------------------------------------------------------------------------
CREATE TABLE roles (
  id            SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code          VARCHAR(50)  NOT NULL,
  name          VARCHAR(100) NOT NULL,
  description   VARCHAR(255) NULL,
  is_staff      TINYINT(1)   NOT NULL DEFAULT 0,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_roles_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE permissions (
  id            SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code          VARCHAR(80)  NOT NULL,
  description   VARCHAR(255) NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_permissions_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_permissions (
  role_id       SMALLINT UNSIGNED NOT NULL,
  permission_id SMALLINT UNSIGNED NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (role_id, permission_id),
  KEY idx_role_permissions_permission (permission_id),
  CONSTRAINT fk_role_permissions_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE,
  CONSTRAINT fk_role_permissions_permission FOREIGN KEY (permission_id) REFERENCES permissions (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE users (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email          VARCHAR(191) NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,
  full_name      VARCHAR(120) NOT NULL,
  phone          VARCHAR(20)  NULL,
  status         ENUM('active','suspended') NOT NULL DEFAULT 'active',
  last_login_at  DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_roles (
  user_id     INT UNSIGNED NOT NULL,
  role_id     SMALLINT UNSIGNED NOT NULL,
  assigned_by INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, role_id),
  KEY idx_user_roles_role (role_id),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE RESTRICT,
  CONSTRAINT fk_user_roles_assigned_by FOREIGN KEY (assigned_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Server-side sessions. Only a SHA-256 hash of the cookie token is stored.
CREATE TABLE sessions (
  id           CHAR(64)     NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  ip_address   VARCHAR(45)  NULL,
  user_agent   VARCHAR(255) NULL,
  expires_at   DATETIME     NOT NULL,
  last_seen_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_sessions_user (user_id),
  KEY idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE customer_profiles (
  user_id           INT UNSIGNED NOT NULL,
  alternate_phone   VARCHAR(20) NULL,
  date_of_birth     DATE NULL,
  newsletter_opt_in TINYINT(1) NOT NULL DEFAULT 0,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_customer_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE customer_addresses (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  label         VARCHAR(40)  NOT NULL DEFAULT 'Home',
  full_name     VARCHAR(120) NOT NULL,
  phone         VARCHAR(20)  NOT NULL,
  line1         VARCHAR(200) NOT NULL,
  line2         VARCHAR(200) NULL,
  landmark      VARCHAR(120) NULL,
  city          VARCHAR(80)  NOT NULL,
  state         VARCHAR(80)  NOT NULL,
  pincode       CHAR(6)      NOT NULL,
  is_default    TINYINT(1)   NOT NULL DEFAULT 0,
  is_deleted    TINYINT(1)   NOT NULL DEFAULT 0,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_customer_addresses_user (user_id, is_deleted),
  CONSTRAINT fk_customer_addresses_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE wholesale_profiles (
  user_id           INT UNSIGNED NOT NULL,
  business_name     VARCHAR(150) NOT NULL,
  business_type     VARCHAR(60)  NOT NULL,
  gst_number        VARCHAR(15)  NULL,
  business_address  VARCHAR(300) NOT NULL,
  city              VARCHAR(80)  NOT NULL,
  state             VARCHAR(80)  NOT NULL,
  pincode           CHAR(6)      NOT NULL,
  expected_monthly_volume_kg DECIMAL(12,3) NULL,
  status            ENUM('pending','approved','rejected','suspended') NOT NULL DEFAULT 'pending',
  reviewed_by       INT UNSIGNED NULL,
  reviewed_at       DATETIME NULL,
  review_notes      VARCHAR(500) NULL,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_wholesale_profiles_gst (gst_number),
  KEY idx_wholesale_profiles_status (status),
  CONSTRAINT fk_wholesale_profiles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_wholesale_profiles_reviewer FOREIGN KEY (reviewed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
CREATE TABLE categories (
  id           SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(80)  NOT NULL,
  slug         VARCHAR(100) NOT NULL,
  description  VARCHAR(500) NULL,
  image_url    VARCHAR(500) NULL,
  sort_order   SMALLINT     NOT NULL DEFAULT 0,
  is_active    TINYINT(1)   NOT NULL DEFAULT 1,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_slug (slug),
  UNIQUE KEY uq_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE products (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id        SMALLINT UNSIGNED NOT NULL,
  sku                VARCHAR(40)  NOT NULL,
  name               VARCHAR(150) NOT NULL,
  slug               VARCHAR(170) NOT NULL,
  short_description  VARCHAR(300) NULL,
  description        TEXT NULL,
  -- orchard = grown in FruitBasket's own orchard, procured = bought from suppliers
  source_type        ENUM('orchard','procured') NOT NULL,
  origin             VARCHAR(120) NULL,
  grade              VARCHAR(40)  NULL,
  quality_notes      VARCHAR(500) NULL,
  unit               ENUM('kg','piece','dozen','box') NOT NULL DEFAULT 'kg',
  unit_label         VARCHAR(40)  NULL,
  price              DECIMAL(12,2) NOT NULL,
  compare_at_price   DECIMAL(12,2) NULL,
  min_order_qty      DECIMAL(12,3) NOT NULL DEFAULT 1.000,
  qty_step           DECIMAL(12,3) NOT NULL DEFAULT 1.000,
  max_order_qty      DECIMAL(12,3) NULL,
  is_active          TINYINT(1) NOT NULL DEFAULT 1,
  is_featured        TINYINT(1) NOT NULL DEFAULT 0,
  is_seasonal        TINYINT(1) NOT NULL DEFAULT 0,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_products_sku (sku),
  UNIQUE KEY uq_products_slug (slug),
  KEY idx_products_category (category_id, is_active),
  KEY idx_products_source (source_type, is_active),
  KEY idx_products_flags (is_active, is_featured, is_seasonal),
  FULLTEXT KEY ftx_products_search (name, short_description),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT,
  CONSTRAINT chk_products_price CHECK (price >= 0),
  CONSTRAINT chk_products_qty CHECK (min_order_qty > 0 AND qty_step > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE product_images (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id  INT UNSIGNED NOT NULL,
  url         VARCHAR(500) NOT NULL,
  alt_text    VARCHAR(200) NULL,
  sort_order  SMALLINT NOT NULL DEFAULT 0,
  is_primary  TINYINT(1) NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_product_images_product (product_id, sort_order),
  CONSTRAINT fk_product_images_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tiered wholesale pricing. Only orchard products may have rows here (enforced in the service layer).
CREATE TABLE wholesale_pricing (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id     INT UNSIGNED NOT NULL,
  min_quantity   DECIMAL(12,3) NOT NULL,
  price_per_unit DECIMAL(12,2) NOT NULL,
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wholesale_pricing_tier (product_id, min_quantity),
  CONSTRAINT fk_wholesale_pricing_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
  CONSTRAINT chk_wholesale_pricing CHECK (min_quantity > 0 AND price_per_unit >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Suppliers, procurement and orchard production
-- ---------------------------------------------------------------------------
CREATE TABLE suppliers (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name            VARCHAR(150) NOT NULL,
  contact_person  VARCHAR(120) NULL,
  phone           VARCHAR(20)  NULL,
  email           VARCHAR(191) NULL,
  gst_number      VARCHAR(15)  NULL,
  address         VARCHAR(300) NULL,
  city            VARCHAR(80)  NULL,
  state           VARCHAR(80)  NULL,
  fruits_supplied VARCHAR(300) NULL,
  payment_terms   VARCHAR(100) NULL,
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_suppliers_name (name),
  KEY idx_suppliers_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE procurement_orders (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  po_number       VARCHAR(30)  NOT NULL,
  supplier_id     INT UNSIGNED NOT NULL,
  order_date      DATE NOT NULL,
  expected_date   DATE NULL,
  received_at     DATETIME NULL,
  status          ENUM('ordered','received','cancelled') NOT NULL DEFAULT 'ordered',
  total_cost      DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  amount_paid     DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  payment_status  ENUM('unpaid','partial','paid') NOT NULL DEFAULT 'unpaid',
  notes           VARCHAR(500) NULL,
  created_by      INT UNSIGNED NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_procurement_orders_po (po_number),
  KEY idx_procurement_orders_supplier (supplier_id, order_date),
  KEY idx_procurement_orders_status (status, payment_status),
  CONSTRAINT fk_procurement_orders_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers (id) ON DELETE RESTRICT,
  CONSTRAINT fk_procurement_orders_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE procurement_items (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  procurement_order_id  INT UNSIGNED NOT NULL,
  product_id            INT UNSIGNED NOT NULL,
  quantity              DECIMAL(12,3) NOT NULL,
  unit_cost             DECIMAL(12,2) NOT NULL,
  line_total            DECIMAL(12,2) NOT NULL,
  grade                 VARCHAR(40) NULL,
  quality_notes         VARCHAR(300) NULL,
  expiry_date           DATE NULL,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_procurement_items_order (procurement_order_id),
  KEY idx_procurement_items_product (product_id),
  CONSTRAINT fk_procurement_items_order FOREIGN KEY (procurement_order_id) REFERENCES procurement_orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_procurement_items_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT,
  CONSTRAINT chk_procurement_items CHECK (quantity > 0 AND unit_cost >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE supplier_payments (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  procurement_order_id  INT UNSIGNED NOT NULL,
  supplier_id           INT UNSIGNED NOT NULL,
  amount                DECIMAL(12,2) NOT NULL,
  paid_on               DATE NOT NULL,
  method                ENUM('cash','bank_transfer','upi','cheque') NOT NULL,
  reference             VARCHAR(100) NULL,
  notes                 VARCHAR(300) NULL,
  recorded_by           INT UNSIGNED NULL,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_supplier_payments_order (procurement_order_id),
  KEY idx_supplier_payments_supplier (supplier_id, paid_on),
  CONSTRAINT fk_supplier_payments_order FOREIGN KEY (procurement_order_id) REFERENCES procurement_orders (id) ON DELETE RESTRICT,
  CONSTRAINT fk_supplier_payments_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers (id) ON DELETE RESTRICT,
  CONSTRAINT fk_supplier_payments_recorded_by FOREIGN KEY (recorded_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_supplier_payments_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE orchard_harvests (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  harvest_code   VARCHAR(30)  NOT NULL,
  product_id     INT UNSIGNED NOT NULL,
  orchard_block  VARCHAR(60)  NOT NULL,
  harvest_date   DATE NOT NULL,
  quantity       DECIMAL(12,3) NOT NULL,
  grade          VARCHAR(40)  NOT NULL,
  quality_notes  VARCHAR(500) NULL,
  brix_level     DECIMAL(4,1) NULL,
  production_cost DECIMAL(12,2) NULL,
  recorded_by    INT UNSIGNED NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_orchard_harvests_code (harvest_code),
  KEY idx_orchard_harvests_product (product_id, harvest_date),
  CONSTRAINT fk_orchard_harvests_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT,
  CONSTRAINT fk_orchard_harvests_recorded_by FOREIGN KEY (recorded_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_orchard_harvests_qty CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Inventory
-- ---------------------------------------------------------------------------
-- One row per product: the authoritative sellable quantity (locked FOR UPDATE at checkout).
CREATE TABLE inventory (
  product_id           INT UNSIGNED NOT NULL,
  quantity_on_hand     DECIMAL(12,3) NOT NULL DEFAULT 0.000,
  low_stock_threshold  DECIMAL(12,3) NOT NULL DEFAULT 10.000,
  created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (product_id),
  CONSTRAINT fk_inventory_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
  CONSTRAINT chk_inventory_non_negative CHECK (quantity_on_hand >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Each receipt of stock (orchard harvest, procurement delivery, manual) is a batch; sales consume batches FIFO.
CREATE TABLE product_batches (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  batch_code           VARCHAR(40)  NOT NULL,
  product_id           INT UNSIGNED NOT NULL,
  source_type          ENUM('orchard','procurement','adjustment') NOT NULL,
  orchard_harvest_id   INT UNSIGNED NULL,
  procurement_item_id  INT UNSIGNED NULL,
  quantity_received    DECIMAL(12,3) NOT NULL,
  quantity_remaining   DECIMAL(12,3) NOT NULL,
  unit_cost            DECIMAL(12,2) NULL,
  grade                VARCHAR(40)  NULL,
  quality_notes        VARCHAR(500) NULL,
  received_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expiry_date          DATE NULL,
  created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_product_batches_code (batch_code),
  KEY idx_product_batches_fifo (product_id, quantity_remaining, received_at),
  KEY idx_product_batches_source (source_type),
  CONSTRAINT fk_product_batches_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT,
  CONSTRAINT fk_product_batches_harvest FOREIGN KEY (orchard_harvest_id) REFERENCES orchard_harvests (id) ON DELETE SET NULL,
  CONSTRAINT fk_product_batches_procurement_item FOREIGN KEY (procurement_item_id) REFERENCES procurement_items (id) ON DELETE SET NULL,
  CONSTRAINT chk_product_batches_qty CHECK (quantity_remaining >= 0 AND quantity_remaining <= quantity_received)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Immutable ledger of every stock movement.
CREATE TABLE inventory_transactions (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id       INT UNSIGNED NOT NULL,
  batch_id         INT UNSIGNED NULL,
  type             ENUM('harvest','procurement','sale','cancellation','return','adjustment','spoilage') NOT NULL,
  quantity_change  DECIMAL(12,3) NOT NULL,
  balance_after    DECIMAL(12,3) NOT NULL,
  reference_type   VARCHAR(40) NULL,
  reference_id     INT UNSIGNED NULL,
  reason           VARCHAR(300) NULL,
  created_by       INT UNSIGNED NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_inventory_transactions_product (product_id, created_at),
  KEY idx_inventory_transactions_reference (reference_type, reference_id),
  KEY idx_inventory_transactions_batch (batch_id),
  CONSTRAINT fk_inventory_transactions_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT,
  CONSTRAINT fk_inventory_transactions_batch FOREIGN KEY (batch_id) REFERENCES product_batches (id) ON DELETE SET NULL,
  CONSTRAINT fk_inventory_transactions_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Cart
-- ---------------------------------------------------------------------------
CREATE TABLE carts (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_carts_user (user_id),
  CONSTRAINT fk_carts_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE cart_items (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  cart_id     INT UNSIGNED NOT NULL,
  product_id  INT UNSIGNED NOT NULL,
  quantity    DECIMAL(12,3) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_cart_items_product (cart_id, product_id),
  KEY idx_cart_items_product (product_id),
  CONSTRAINT fk_cart_items_cart FOREIGN KEY (cart_id) REFERENCES carts (id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_items_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
  CONSTRAINT chk_cart_items_qty CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Orders, payments, delivery and returns
-- ---------------------------------------------------------------------------
CREATE TABLE orders (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_number     VARCHAR(30) NOT NULL,
  user_id          INT UNSIGNED NOT NULL,
  channel          ENUM('retail','wholesale') NOT NULL DEFAULT 'retail',
  status           ENUM('pending','confirmed','processing','packed','out_for_delivery','delivered','cancelled','returned') NOT NULL DEFAULT 'pending',
  payment_method   VARCHAR(30) NOT NULL DEFAULT 'cod',
  payment_status   ENUM('pending','collected','failed','refunded') NOT NULL DEFAULT 'pending',
  -- Snapshot of who placed the order, so history stays accurate after profile edits
  customer_name    VARCHAR(120) NOT NULL,
  customer_email   VARCHAR(191) NOT NULL,
  customer_phone   VARCHAR(20)  NOT NULL,
  subtotal         DECIMAL(12,2) NOT NULL,
  delivery_fee     DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  discount_total   DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  grand_total      DECIMAL(12,2) NOT NULL,
  customer_notes   VARCHAR(500) NULL,
  cancel_reason    VARCHAR(300) NULL,
  idempotency_key  VARCHAR(64)  NOT NULL,
  placed_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  delivered_at     DATETIME NULL,
  cancelled_at     DATETIME NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_orders_number (order_number),
  -- Prevents the same checkout submission from creating two orders
  UNIQUE KEY uq_orders_idempotency (user_id, idempotency_key),
  KEY idx_orders_user (user_id, placed_at),
  KEY idx_orders_status (status, placed_at),
  KEY idx_orders_placed (placed_at),
  KEY idx_orders_channel (channel, placed_at),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT chk_orders_totals CHECK (subtotal >= 0 AND grand_total >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE order_items (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id      INT UNSIGNED NOT NULL,
  product_id    INT UNSIGNED NOT NULL,
  product_name  VARCHAR(150) NOT NULL,
  sku           VARCHAR(40)  NOT NULL,
  source_type   ENUM('orchard','procured') NOT NULL,
  unit          VARCHAR(20)  NOT NULL,
  quantity      DECIMAL(12,3) NOT NULL,
  unit_price    DECIMAL(12,2) NOT NULL,
  line_total    DECIMAL(12,2) NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_order_items_order (order_id),
  KEY idx_order_items_product (product_id),
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT,
  CONSTRAINT chk_order_items_qty CHECK (quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Exact delivery address chosen at checkout (snapshot, not a reference that can change).
CREATE TABLE order_addresses (
  order_id               INT UNSIGNED NOT NULL,
  source_address_id      INT UNSIGNED NULL,
  full_name              VARCHAR(120) NOT NULL,
  phone                  VARCHAR(20)  NOT NULL,
  email                  VARCHAR(191) NOT NULL,
  line1                  VARCHAR(200) NOT NULL,
  line2                  VARCHAR(200) NULL,
  landmark               VARCHAR(120) NULL,
  city                   VARCHAR(80)  NOT NULL,
  state                  VARCHAR(80)  NOT NULL,
  pincode                CHAR(6)      NOT NULL,
  delivery_instructions  VARCHAR(500) NULL,
  created_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (order_id),
  KEY idx_order_addresses_pincode (pincode),
  CONSTRAINT fk_order_addresses_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_addresses_source FOREIGN KEY (source_address_id) REFERENCES customer_addresses (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE order_status_history (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id     INT UNSIGNED NOT NULL,
  from_status  VARCHAR(30) NULL,
  to_status    VARCHAR(30) NOT NULL,
  note         VARCHAR(500) NULL,
  changed_by   INT UNSIGNED NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_order_status_history_order (order_id, created_at),
  CONSTRAINT fk_order_status_history_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_status_history_user FOREIGN KEY (changed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Payment records. `method`/`provider` keep the design open for future online gateways.
CREATE TABLE payments (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id           INT UNSIGNED NOT NULL,
  method             VARCHAR(30)  NOT NULL DEFAULT 'cod',
  provider           VARCHAR(40)  NULL,
  provider_reference VARCHAR(120) NULL,
  amount             DECIMAL(12,2) NOT NULL,
  amount_collected   DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  amount_refunded    DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  status             ENUM('pending','collected','failed','refunded') NOT NULL DEFAULT 'pending',
  collected_by       INT UNSIGNED NULL,
  collected_at       DATETIME NULL,
  refunded_at        DATETIME NULL,
  notes              VARCHAR(500) NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payments_order (order_id),
  KEY idx_payments_status (status, collected_at),
  KEY idx_payments_collector (collected_by, collected_at),
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_collected_by FOREIGN KEY (collected_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE delivery_assignments (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id           INT UNSIGNED NOT NULL,
  delivery_staff_id  INT UNSIGNED NOT NULL,
  status             ENUM('assigned','out_for_delivery','delivered','failed','reassigned') NOT NULL DEFAULT 'assigned',
  assigned_by        INT UNSIGNED NULL,
  assigned_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at         DATETIME NULL,
  completed_at       DATETIME NULL,
  notes              VARCHAR(500) NULL,
  created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_delivery_assignments_order (order_id),
  KEY idx_delivery_assignments_staff (delivery_staff_id, status),
  CONSTRAINT fk_delivery_assignments_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_delivery_assignments_staff FOREIGN KEY (delivery_staff_id) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_delivery_assignments_assigned_by FOREIGN KEY (assigned_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE returns (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id        INT UNSIGNED NOT NULL,
  requested_by    INT UNSIGNED NULL,
  reason          VARCHAR(500) NOT NULL,
  status          ENUM('requested','approved','rejected','completed') NOT NULL DEFAULT 'requested',
  refund_amount   DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  restocked       TINYINT(1) NOT NULL DEFAULT 0,
  processed_by    INT UNSIGNED NULL,
  processed_at    DATETIME NULL,
  resolution_note VARCHAR(500) NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_returns_order (order_id),
  KEY idx_returns_status (status),
  CONSTRAINT fk_returns_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_returns_requested_by FOREIGN KEY (requested_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_returns_processed_by FOREIGN KEY (processed_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Finance, marketing and audit
-- ---------------------------------------------------------------------------
CREATE TABLE expenses (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  expense_date  DATE NOT NULL,
  category      ENUM('orchard','transport','packaging','salaries','utilities','marketing','maintenance','other') NOT NULL,
  amount        DECIMAL(12,2) NOT NULL,
  description   VARCHAR(300) NOT NULL,
  reference     VARCHAR(100) NULL,
  recorded_by   INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_expenses_date (expense_date, category),
  CONSTRAINT fk_expenses_recorded_by FOREIGN KEY (recorded_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_expenses_amount CHECK (amount > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE testimonials (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_name  VARCHAR(120) NOT NULL,
  location       VARCHAR(80)  NULL,
  rating         TINYINT UNSIGNED NOT NULL DEFAULT 5,
  message        VARCHAR(600) NOT NULL,
  is_published   TINYINT(1) NOT NULL DEFAULT 1,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT chk_testimonials_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE newsletter_subscribers (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email       VARCHAR(191) NOT NULL,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_newsletter_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_logs (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NULL,
  action       VARCHAR(80)  NOT NULL,
  entity_type  VARCHAR(50)  NOT NULL,
  entity_id    VARCHAR(50)  NULL,
  details      TEXT NULL,
  ip_address   VARCHAR(45)  NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_logs_entity (entity_type, entity_id),
  KEY idx_audit_logs_user (user_id, created_at),
  KEY idx_audit_logs_created (created_at),
  CONSTRAINT fk_audit_logs_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
