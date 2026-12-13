-- Verified product reviews with moderation, plus cached rating totals on products.
-- A review can only be written by a customer who received the product (see reviewService).

ALTER TABLE products
  ADD COLUMN rating_average DECIMAL(3,2) NOT NULL DEFAULT 0 AFTER is_seasonal;

ALTER TABLE products
  ADD COLUMN rating_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER rating_average;

CREATE TABLE product_reviews (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  product_id       INT UNSIGNED NOT NULL,
  user_id          INT UNSIGNED NOT NULL,
  order_id         INT UNSIGNED NOT NULL COMMENT 'Delivered order that proves the purchase',
  rating           TINYINT UNSIGNED NOT NULL,
  title            VARCHAR(120) NULL,
  body             VARCHAR(2000) NULL,
  status           ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  moderation_note  VARCHAR(300) NULL,
  moderated_by     INT UNSIGNED NULL,
  moderated_at     DATETIME NULL,
  reply_text       VARCHAR(1000) NULL,
  replied_by       INT UNSIGNED NULL,
  replied_at       DATETIME NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reviews_user_product (user_id, product_id),
  KEY idx_reviews_product_status (product_id, status, created_at),
  KEY idx_reviews_status_created (status, created_at),
  CONSTRAINT fk_reviews_product   FOREIGN KEY (product_id)   REFERENCES products (id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_user      FOREIGN KEY (user_id)      REFERENCES users (id)    ON DELETE CASCADE,
  CONSTRAINT fk_reviews_order     FOREIGN KEY (order_id)     REFERENCES orders (id),
  CONSTRAINT fk_reviews_moderator FOREIGN KEY (moderated_by) REFERENCES users (id)    ON DELETE SET NULL,
  CONSTRAINT fk_reviews_replier   FOREIGN KEY (replied_by)   REFERENCES users (id)    ON DELETE SET NULL,
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
