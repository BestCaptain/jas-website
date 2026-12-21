-- D1 / SQLite. Apply to a disposable test database before any production use.
CREATE TABLE order_requests (
  id TEXT PRIMARY KEY NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  request_fingerprint TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'received'
    CHECK(status IN ('received','contacted','confirmed','fulfilled','cancelled')),
  product_id TEXT NOT NULL, product_name TEXT NOT NULL, sku TEXT NOT NULL,
  catalog_revision TEXT NOT NULL, color_id TEXT NOT NULL, color_name TEXT NOT NULL,
  color_hex TEXT NOT NULL, garment_size TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity=1),
  item_minor INTEGER NOT NULL CHECK(item_minor>=0),
  currency TEXT NOT NULL CHECK(length(currency)=3),
  shipping_minor INTEGER CHECK(shipping_minor IS NULL OR shipping_minor>=0),
  full_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL,
  country_code TEXT NOT NULL, region TEXT, city TEXT, district TEXT,
  address_line_1 TEXT NOT NULL, address_line_2 TEXT, postal_code TEXT, instructions TEXT
);
CREATE INDEX requests_by_status ON order_requests(status,created_at);
CREATE TABLE notification_jobs (
  request_id TEXT PRIMARY KEY NOT NULL REFERENCES order_requests(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','failed')),
  attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  lease_until TEXT, last_error_code TEXT
);
CREATE INDEX jobs_due ON notification_jobs(state,next_attempt_at);
CREATE TABLE status_history (
  id INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES order_requests(id) ON DELETE CASCADE,
  changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  staff_id TEXT NOT NULL, old_status TEXT NOT NULL, new_status TEXT NOT NULL
);
