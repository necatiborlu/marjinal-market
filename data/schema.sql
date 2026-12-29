CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  , active INTEGER NOT NULL DEFAULT 1, role TEXT NOT NULL DEFAULT 'user', first_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '', phone_verified_at TEXT);

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER,
    role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

CREATE TABLE addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    city TEXT NOT NULL,
    district TEXT NOT NULL,
    neighborhood TEXT NOT NULL,
    full_address TEXT NOT NULL,
    building TEXT NOT NULL,
    apartment TEXT NOT NULL,
    zip TEXT,
    phone TEXT NOT NULL DEFAULT '',
    floor TEXT NOT NULL DEFAULT '',
    courier_note TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

CREATE TABLE products (
    id TEXT PRIMARY KEY,
    service TEXT NOT NULL CHECK (service IN ('water', 'market')),
    name TEXT NOT NULL,
    brand TEXT NOT NULL,
    unit_text TEXT NOT NULL,
    price_kurus INTEGER NOT NULL CHECK (price_kurus >= 0),
    available INTEGER NOT NULL DEFAULT 1,
    stock_count INTEGER NOT NULL DEFAULT 0,
    exchange_eligible INTEGER NOT NULL DEFAULT 0
  , category_slug TEXT NOT NULL DEFAULT '', size TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL DEFAULT '', stock_reserved INTEGER NOT NULL DEFAULT 0, low_stock_threshold INTEGER NOT NULL DEFAULT 10, category_id INTEGER, brand_id INTEGER, service_type TEXT, slug TEXT, compare_price_kurus INTEGER, stock_on_hand INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '', image_thumb_url TEXT NOT NULL DEFAULT '', old_price_kurus INTEGER);

CREATE TABLE categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service TEXT NOT NULL CHECK (service IN ('market', 'water')),
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1
  , description TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '');

CREATE TABLE brands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service TEXT NOT NULL CHECK (service IN ('market', 'water')),
    name TEXT NOT NULL UNIQUE,
    active INTEGER NOT NULL DEFAULT 1
  );

CREATE TABLE service_zones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    city TEXT NOT NULL,
    district TEXT NOT NULL,
    neighborhood TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    delivery_fee_kurus INTEGER NOT NULL DEFAULT 0,
    minimum_cart_kurus INTEGER NOT NULL DEFAULT 0,
    immediate_delivery INTEGER NOT NULL DEFAULT 1
  );

CREATE TABLE delivery_slots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1
  );

CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

CREATE TABLE order_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL,
    status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')), old_status TEXT, new_status TEXT, changed_by TEXT NOT NULL DEFAULT 'system',
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  );

CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

CREATE TABLE orders (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    address_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'received',
    payment_method TEXT NOT NULL CHECK (payment_method = 'cash_on_delivery'),
    subtotal_kurus INTEGER NOT NULL,
    delivery_fee_kurus INTEGER NOT NULL,
    total_kurus INTEGER NOT NULL,
    delivery_note TEXT NOT NULL DEFAULT '',
    water_exchange_enabled INTEGER NOT NULL DEFAULT 0,
    empty_carboy_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), delivery_mode TEXT NOT NULL DEFAULT 'now', delivery_slot_id INTEGER, admin_note TEXT NOT NULL DEFAULT '', approved_by INTEGER, approved_at TEXT, rejected_by INTEGER, rejected_at TEXT, rejection_reason TEXT NOT NULL DEFAULT '', public_order_number TEXT, discount_kurus INTEGER NOT NULL DEFAULT 0, deposit_kurus INTEGER NOT NULL DEFAULT 0, address_city_snapshot TEXT NOT NULL DEFAULT '', address_district_snapshot TEXT NOT NULL DEFAULT '', address_neighborhood_snapshot TEXT NOT NULL DEFAULT '', address_full_snapshot TEXT NOT NULL DEFAULT '', address_building_snapshot TEXT NOT NULL DEFAULT '', address_floor_snapshot TEXT NOT NULL DEFAULT '', address_apartment_snapshot TEXT NOT NULL DEFAULT '', address_phone_snapshot TEXT NOT NULL DEFAULT '', address_note_snapshot TEXT NOT NULL DEFAULT '', previous_status TEXT, status_version INTEGER NOT NULL DEFAULT 1, status_updated_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (address_id) REFERENCES addresses(id)
  );

CREATE TABLE order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    name_snapshot TEXT NOT NULL,
    unit_price_kurus INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0), product_name_snapshot TEXT, category_snapshot TEXT, unit_text_snapshot TEXT, unit_price_kurus_snapshot INTEGER, line_total_kurus INTEGER, image_url_snapshot TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
  );

CREATE TABLE carts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

CREATE TABLE cart_items (
    cart_id INTEGER NOT NULL,
    product_id TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (cart_id, product_id),
    FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
  );

CREATE TABLE inventory_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL,
    type TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    before_on_hand INTEGER NOT NULL,
    after_on_hand INTEGER NOT NULL,
    reference_type TEXT NOT NULL DEFAULT '',
    reference_id TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL DEFAULT 'system',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (product_id) REFERENCES products(id)
  );

CREATE UNIQUE INDEX idx_orders_public_order_number_unique ON orders(public_order_number);

CREATE TABLE sms_verifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        public_id TEXT NOT NULL UNIQUE,
        purpose TEXT NOT NULL,
        phone TEXT NOT NULL,
        user_id INTEGER,
        email TEXT,
        code_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        ip TEXT,
        provider_job_id TEXT,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        consumed_at INTEGER
    );

CREATE INDEX idx_sms_verifications_phone ON sms_verifications (phone, created_at);

CREATE INDEX idx_sms_verifications_ip ON sms_verifications (ip, created_at);

