ALTER TABLE orders ADD COLUMN mp_order_id TEXT;
CREATE UNIQUE INDEX orders_mp_order_id ON orders(mp_order_id);
