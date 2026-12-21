ALTER TABLE order_requests ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notification_jobs ADD COLUMN lease_id TEXT;
ALTER TABLE status_history ADD COLUMN shipping_minor INTEGER;
CREATE INDEX requests_by_date ON order_requests(created_at DESC,id);
CREATE TABLE submission_limits (
  bucket TEXT PRIMARY KEY,
  expires INTEGER NOT NULL,
  count INTEGER NOT NULL
);
CREATE INDEX limits_expire ON submission_limits(expires);
