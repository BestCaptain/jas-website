-- The payment method the customer asked for and the language they used. No card or bank details.
ALTER TABLE order_requests ADD COLUMN payment_method TEXT NOT NULL DEFAULT '';
ALTER TABLE order_requests ADD COLUMN language TEXT NOT NULL DEFAULT 'en';
