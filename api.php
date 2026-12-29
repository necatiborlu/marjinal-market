<?php
/**
 * Marjinal Market - PHP backend (Node/Express + SQLite portu)
 * Tüm /api/* uçlarını karşılar. Frontend değişmeden çalışır.
 */
declare(strict_types=1);
mb_internal_encoding('UTF-8');

// ---- Konfig ----
$CONFIG = [
    'ADMIN_EMAIL'   => (getenv('ADMIN_EMAIL') ?: 'admin@example.com'),
    'ADMIN_PASSWORD'=> (getenv('ADMIN_PASSWORD') ?: bin2hex(random_bytes(16))),
    'SESSION_DAYS'  => 7,
    'DB_PATH'       => __DIR__ . '/data/app.sqlite',
    'UPLOAD_DIR'    => __DIR__ . '/uploads/products',
];
$LEGACY_COOKIE = 'ibo_session';

// ---- Hata & çıktı ----
error_reporting(E_ALL);
ini_set('display_errors', '0');
@ini_set('log_errors', '1');

function send_no_store_headers(): void {
    header('Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate');
    header('Pragma: no-cache');
    header('Expires: 0');
}

function json_out(int $status, $data): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function send_error(int $status, string $message, $details = null): void {
    $out = ['error' => $message];
    if ($details !== null) $out['details'] = $details;
    json_out($status, $out);
}

// ---- DB ----
function db(): PDO {
    global $CONFIG;
    static $pdo = null;
    if ($pdo === null) {
        $pdo = new PDO('sqlite:' . $CONFIG['DB_PATH'], null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        $pdo->exec('PRAGMA journal_mode = WAL');
        $pdo->exec('PRAGMA foreign_keys = ON');
        $pdo->exec('PRAGMA busy_timeout = 5000');
    }
    return $pdo;
}
function q(string $sql, array $params = []): PDOStatement {
    $st = db()->prepare($sql);
    // Parametreleri tipine göre bağla: integer karşılaştırmaları (ör. SQLite
    // ifade affinity'si olmayan "a - b >= ?") string binding'de bozulur.
    $i = 1;
    foreach ($params as $val) {
        if (is_int($val)) $type = PDO::PARAM_INT;
        elseif (is_bool($val)) { $val = $val ? 1 : 0; $type = PDO::PARAM_INT; }
        elseif ($val === null) $type = PDO::PARAM_NULL;
        else $type = PDO::PARAM_STR;
        $st->bindValue($i++, $val, $type);
    }
    $st->execute();
    return $st;
}
function one(string $sql, array $params = []) {
    $r = q($sql, $params)->fetch();
    return $r === false ? null : $r;
}
function all(string $sql, array $params = []): array {
    return q($sql, $params)->fetchAll();
}
function lastId(): string { return db()->lastInsertId(); }

// ---- Yardımcılar ----
function now_iso(): string { return gmdate('Y-m-d\TH:i:s.000\Z'); }
function clean($v, int $max = 500): string {
    $s = trim((string)($v ?? ''));
    return mb_substr($s, 0, $max);
}
function email_norm($v): string { return strtolower(clean($v, 160)); }
function valid_email(string $v): bool { return (bool)preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $v); }
function normalize_text($v): string {
    $s = clean($v, 200);
    $s = mb_strtolower($s, 'UTF-8');
    $map = ['İ'=>'i','I'=>'i','ı'=>'i','Ş'=>'s','ş'=>'s','Ğ'=>'g','ğ'=>'g','Ü'=>'u','ü'=>'u','Ö'=>'o','ö'=>'o','Ç'=>'c','ç'=>'c',
            'â'=>'a','î'=>'i','û'=>'u','é'=>'e','è'=>'e'];
    $s = strtr($s, $map);
    return $s;
}
function hash_token(string $t): string { return hash('sha256', $t); }
function session_cookie_name(string $role): string { return $role === 'admin' ? 'ibo_admin_session' : 'ibo_user_session'; }

function set_session_cookie(string $role, string $token): void {
    global $CONFIG, $LEGACY_COOKIE;
    $maxAge = $CONFIG['SESSION_DAYS'] * 86400;
    $opts = ['expires' => time() + $maxAge, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax'];
    setcookie(session_cookie_name($role), $token, $opts);
    setcookie($LEGACY_COOKIE, '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
}
function clear_session_cookie(string $role): void {
    global $LEGACY_COOKIE;
    $opts = ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax'];
    setcookie(session_cookie_name($role), '', $opts);
    setcookie($LEGACY_COOKIE, '', $opts);
}

function start_session_for(string $role, ?int $userId = null): void {
    global $CONFIG;
    $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    $expires = gmdate('Y-m-d H:i:s', time() + $CONFIG['SESSION_DAYS'] * 86400);
    q('INSERT INTO sessions (token_hash, user_id, role, expires_at) VALUES (?, ?, ?, ?)',
        [hash_token($token), $userId, $role, $expires]);
    set_session_cookie($role, $token);
}
function clear_session(string $role): void {
    global $LEGACY_COOKIE;
    foreach ([session_cookie_name($role), $LEGACY_COOKIE] as $cn) {
        if (!empty($_COOKIE[$cn])) {
            q('DELETE FROM sessions WHERE token_hash = ?', [hash_token($_COOKIE[$cn])]);
        }
    }
    clear_session_cookie($role);
}
function get_session(?string $role) {
    global $CONFIG, $LEGACY_COOKIE;
    $cn = $role ? session_cookie_name($role) : null;
    $token = null;
    if ($cn && !empty($_COOKIE[$cn])) $token = $_COOKIE[$cn];
    elseif (!empty($_COOKIE[$LEGACY_COOKIE])) $token = $_COOKIE[$LEGACY_COOKIE];
    if (!$token && !$role) {
        foreach (['ibo_user_session','ibo_admin_session',$LEGACY_COOKIE] as $c) {
            if (!empty($_COOKIE[$c])) { $token = $_COOKIE[$c]; break; }
        }
    }
    if (!$token) return null;
    $row = one(
        "SELECT s.*, u.name AS name, COALESCE(u.email, ?) AS email, u.phone AS phone
         FROM sessions s LEFT JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND (u.active = 1 OR s.role = 'admin')",
        [$CONFIG['ADMIN_EMAIL'], hash_token($token), gmdate('Y-m-d H:i:s')]
    );
    if (!$row) return null;
    if ($role && $row['role'] !== $role) return null;
    return $row;
}
function require_user() {
    $s = get_session('user');
    if ($s) return $s;
    if (get_session('admin')) send_error(403, 'Bu işlemi yapmak için kullanıcı erişimi gerekir.');
    send_error(401, 'Giriş yapmanız gerekiyor.');
}
function require_admin() {
    $s = get_session('admin');
    if ($s) return $s;
    if (get_session('user')) send_error(403, 'Bu işlemi yapmak için yönetici yetkisi gerekir.');
    send_error(401, 'Yönetici girişi gerekiyor.');
}

// ---- Body ----
function body_data(): array {
    $ctype = $_SERVER['CONTENT_TYPE'] ?? ($_SERVER['HTTP_CONTENT_TYPE'] ?? '');
    if (stripos($ctype, 'multipart/form-data') !== false) {
        return $_POST;
    }
    if (stripos($ctype, 'application/x-www-form-urlencoded') !== false) {
        return $_POST;
    }
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) return [];
    $d = json_decode($raw, true);
    return is_array($d) ? $d : [];
}
function bval($body, $key, $default = null) {
    return array_key_exists($key, $body) ? $body[$key] : $default;
}
function is_falsey($v): bool { return $v === false || $v === 'false' || $v === 0 || $v === '0'; }

// ---- Görseller (GD) ----
function store_product_image(?array $file, string $productId) {
    global $CONFIG;
    if (!$file || ($file['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) return '';
    if (($file['error'] ?? 1) !== UPLOAD_ERR_OK) throw new Exception('IMAGE_FORMAT');
    $data = file_get_contents($file['tmp_name']);
    if ($data === false) throw new Exception('IMAGE_FORMAT');
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->buffer($data);
    $allowed = ['image/jpeg' => ['.jpg','.jpeg'], 'image/png' => ['.png'], 'image/webp' => ['.webp']];
    if (!isset($allowed[$mime])) throw new Exception('IMAGE_TYPE');
    $ext = strtolower('.' . pathinfo($file['name'] ?? '', PATHINFO_EXTENSION));
    if (!in_array($ext, $allowed[$mime], true)) throw new Exception('IMAGE_TYPE');
    $info = @getimagesizefromstring($data);
    if (!$info) throw new Exception('IMAGE_FORMAT');
    [$w, $h] = $info;
    if ($w < 200 || $h < 200 || $w > 5000 || $h > 5000) throw new Exception('IMAGE_DIMENSIONS');
    $src = @imagecreatefromstring($data);
    if (!$src) throw new Exception('IMAGE_FORMAT');
    if (function_exists('imagepalettetotruecolor')) @imagepalettetotruecolor($src);

    $slug = preg_replace('/[^a-zA-Z0-9_-]/', '-', clean($productId, 80));
    $rand = bin2hex(random_bytes(6));
    $filename = "{$slug}-{$rand}.webp";
    $thumbFilename = str_replace('.webp', '-thumb.webp', $filename);
    $dir = $CONFIG['UPLOAD_DIR'];
    $thumbDir = $dir . '/thumbs';
    if (!is_dir($thumbDir)) @mkdir($thumbDir, 0775, true);
    $filePath = $dir . '/' . $filename;
    $thumbPath = $thumbDir . '/' . $thumbFilename;

    // Ana görsel: 1600x1600 içine sığdır (büyütmeden)
    $scale = min(1600 / $w, 1600 / $h, 1);
    $nw = max(1, (int)round($w * $scale));
    $nh = max(1, (int)round($h * $scale));
    $main = imagecreatetruecolor($nw, $nh);
    imagealphablending($main, false); imagesavealpha($main, true);
    imagecopyresampled($main, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
    imagewebp($main, $filePath, 82);
    imagedestroy($main);

    // Thumb: 360x360 cover
    $tside = 360;
    $cropScale = max($tside / $w, $tside / $h);
    $cw = (int)round($w * $cropScale);
    $ch = (int)round($h * $cropScale);
    $tmp = imagecreatetruecolor($cw, $ch);
    imagealphablending($tmp, false); imagesavealpha($tmp, true);
    imagecopyresampled($tmp, $src, 0, 0, 0, 0, $cw, $ch, $w, $h);
    $thumb = imagecreatetruecolor($tside, $tside);
    imagealphablending($thumb, false); imagesavealpha($thumb, true);
    $ox = (int)floor(($cw - $tside) / 2);
    $oy = (int)floor(($ch - $tside) / 2);
    imagecopy($thumb, $tmp, 0, 0, $ox, $oy, $tside, $tside);
    imagewebp($thumb, $thumbPath, 78);
    imagedestroy($tmp); imagedestroy($thumb); imagedestroy($src);

    return [
        'url' => "/uploads/products/{$filename}",
        'thumbUrl' => "/uploads/products/thumbs/{$thumbFilename}",
        'filePath' => $filePath,
        'thumbPath' => $thumbPath,
    ];
}
function media_path(string $url): ?string {
    global $CONFIG;
    if ($url && str_starts_with($url, '/uploads/products/')) return __DIR__ . $url;
    return null;
}
function delete_media_if_unused(string $url): void {
    if (!$url) return;
    if (one('SELECT id FROM products WHERE image_url = ? LIMIT 1', [$url])) return;
    if (one('SELECT id FROM order_items WHERE image_url_snapshot = ? LIMIT 1', [$url])) return;
    $fp = media_path($url);
    if ($fp && is_file($fp)) @unlink($fp);
}

function add_inventory_movement($productId, $type, $quantity, $before, $after, $refType, $refId, $note, $createdBy): void {
    q('INSERT INTO inventory_movements (product_id, type, quantity, before_on_hand, after_on_hand, reference_type, reference_id, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$productId, $type, $quantity, $before, $after, $refType ?: '', $refId ?: '', $note ?: '', $createdBy ?: 'system']);
}

// ---- View dönüştürücüler ----
// ---- Ürün indirimi: admin "eski fiyat" girerse gerçek indirim gösterilir ----
function ensure_product_discount_schema(): void {
    static $done = false;
    if ($done) return;
    $done = true;
    $cols = array_column(all('PRAGMA table_info(products)'), 'name');
    if (!in_array('old_price_kurus', $cols, true)) db()->exec('ALTER TABLE products ADD COLUMN old_price_kurus INTEGER');
}
function product_old_price(array $row): ?int {
    $old = (int)($row['old_price_kurus'] ?? 0);
    return $old > (int)$row['price_kurus'] ? $old : null;
}
function product_discount_percent(array $row): ?int {
    $old = product_old_price($row);
    if (!$old) return null;
    $pct = (int)floor(($old - (int)$row['price_kurus']) * 100 / $old);
    return $pct >= 1 ? $pct : null;
}
// Admin formundan gelen eski fiyatı doğrular; boşsa indirim yok demektir
function parse_old_price($raw, int $price): ?int {
    if ($raw === null || $raw === '' || $raw === '0' || $raw === 0) return null;
    if (!is_numeric($raw)) send_error(400, 'İndirimden önceki fiyat sayı olmalıdır.');
    $value = (int)$raw;
    if ($value <= 0) return null;
    if ($value <= $price) send_error(400, 'İndirimden önceki fiyat, satış fiyatından yüksek olmalıdır. İndirim yoksa bu alanı boş bırakın.');
    return $value;
}
function public_product(array $row): array {
    $onHand = $row['stock_on_hand'] ?? $row['stock_count'];
    $reserved = (int)($row['stock_reserved'] ?? 0);
    $sellable = max(0, (int)$onHand - $reserved);
    return [
        'id' => $row['id'],
        'service' => $row['service_type'] ?: $row['service'],
        'name' => $row['name'],
        'brand' => $row['brand'],
        'category' => $row['category_slug'],
        'categoryId' => $row['category_id'] ?: null,
        'size' => $row['size'],
        'description' => $row['description'],
        'imageUrl' => $row['image_url'],
        'imageThumbUrl' => $row['image_thumb_url'] ?? '',
        'unitText' => $row['unit_text'],
        'priceKurus' => (int)$row['price_kurus'],
        'oldPriceKurus' => product_old_price($row),
        'discountPercent' => product_discount_percent($row),
        'stockCount' => (int)$onHand,
        'stockOnHand' => (int)$onHand,
        'stockReserved' => $reserved,
        'sellableStock' => $sellable,
        'lowStockThreshold' => (int)($row['low_stock_threshold'] ?? 10),
        'available' => (bool)($row['available'] && $sellable > 0),
        'isActive' => (bool)$row['available'],
        'exchangeEligible' => (bool)$row['exchange_eligible'],
        'createdAt' => $row['created_at'] ?? null,
        'updatedAt' => ($row['updated_at'] ?? null) ?: ($row['created_at'] ?? null),
    ];
}
function category_view(array $row): array {
    $productCount = array_key_exists('product_count', $row) && $row['product_count'] !== null
        ? (int)$row['product_count']
        : (int)(one('SELECT COUNT(*) AS c FROM products WHERE (category_id = ? OR category_slug = ?) AND available = 1', [$row['id'], $row['slug']])['c'] ?? 0);
    return [
        'id' => (int)$row['id'],
        'name' => $row['name'],
        'slug' => $row['slug'],
        'service' => $row['service'],
        'description' => $row['description'] ?? '',
        'imageUrl' => $row['image_url'] ?? '',
        'isActive' => (bool)$row['active'],
        'active' => (bool)$row['active'],
        'sortOrder' => (int)($row['sort_order'] ?? 0),
        'productCount' => $productCount,
        'createdAt' => $row['created_at'] ?? null,
        'updatedAt' => ($row['updated_at'] ?? null) ?: ($row['created_at'] ?? null),
    ];
}
function public_user(array $session): array {
    $addresses = all('SELECT id, title, city, district, neighborhood, full_address AS fullAddress, building, apartment, zip, phone, floor, courier_note AS courierNote, is_default AS isDefault FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC', [$session['user_id']]);
    foreach ($addresses as &$a) { $a['id'] = (int)$a['id']; $a['isDefault'] = (bool)$a['isDefault']; }
    return ['id' => (int)$session['user_id'], 'name' => $session['name'], 'email' => $session['email'], 'phone' => $session['phone'], 'addresses' => $addresses];
}
function get_or_create_cart(int $userId): array {
    $cart = one('SELECT id FROM carts WHERE user_id = ?', [$userId]);
    if (!$cart) {
        q('INSERT INTO carts (user_id) VALUES (?)', [$userId]);
        $cart = ['id' => (int)lastId()];
    }
    $cart['id'] = (int)$cart['id'];
    return $cart;
}
function public_cart(int $userId): array {
    $cart = get_or_create_cart($userId);
    $rows = all('SELECT ci.product_id AS productId, ci.quantity AS quantity, p.* FROM cart_items ci JOIN products p ON p.id = ci.product_id WHERE ci.cart_id = ? ORDER BY p.service, p.name', [$cart['id']]);
    $items = [];
    $count = 0; $subtotal = 0;
    foreach ($rows as $row) {
        $lineTotal = (int)$row['price_kurus'] * (int)$row['quantity'];
        $items[] = [
            'productId' => $row['productId'],
            'quantity' => (int)$row['quantity'],
            'service' => $row['service'],
            'product' => public_product($row),
            'lineTotalKurus' => $lineTotal,
        ];
        $count += (int)$row['quantity'];
        $subtotal += $lineTotal;
    }
    return ['items' => $items, 'count' => $count, 'subtotalKurus' => $subtotal];
}

const ORDER_JOIN = 'SELECT o.*, a.title AS address_title, a.city, a.district, a.neighborhood, a.full_address, a.building, a.apartment, u.name AS user_name, u.email AS user_email, u.phone AS user_phone FROM orders o JOIN addresses a ON a.id = o.address_id JOIN users u ON u.id = o.user_id';

function order_view(array $row): array {
    $items = all('SELECT product_id AS productId, COALESCE(product_name_snapshot, name_snapshot) AS productName, COALESCE(product_name_snapshot, name_snapshot) AS name, COALESCE(unit_price_kurus_snapshot, unit_price_kurus) AS unitPriceKurus, COALESCE(line_total_kurus, unit_price_kurus * quantity) AS lineTotalKurus, image_url_snapshot AS imageUrl, quantity FROM order_items WHERE order_id = ?', [$row['id']]);
    foreach ($items as &$it) { $it['unitPriceKurus']=(int)$it['unitPriceKurus']; $it['lineTotalKurus']=(int)$it['lineTotalKurus']; $it['quantity']=(int)$it['quantity']; }
    unset($it);
    $address = [
        'title' => $row['address_title'] ?? null,
        'city' => ($row['address_city_snapshot'] ?? '') ?: ($row['city'] ?? ''),
        'district' => ($row['address_district_snapshot'] ?? '') ?: ($row['district'] ?? ''),
        'neighborhood' => ($row['address_neighborhood_snapshot'] ?? '') ?: ($row['neighborhood'] ?? ''),
        'fullAddress' => ($row['address_full_snapshot'] ?? '') ?: ($row['full_address'] ?? ''),
        'building' => ($row['address_building_snapshot'] ?? '') ?: ($row['building'] ?? ''),
        'floor' => ($row['address_floor_snapshot'] ?? ''),
        'apartment' => ($row['address_apartment_snapshot'] ?? '') ?: ($row['apartment'] ?? ''),
        'phone' => ($row['address_phone_snapshot'] ?? ''),
        'courierNote' => ($row['address_note_snapshot'] ?? '') ?: ($row['delivery_note'] ?? ''),
    ];
    $slot = null;
    if (!empty($row['delivery_slot_id'])) {
        $slot = one('SELECT label, starts_at, ends_at FROM delivery_slots WHERE id = ?', [$row['delivery_slot_id']]);
    }
    $out = [
        'id' => $row['id'],
        'orderNumber' => ($row['public_order_number'] ?? '') ?: $row['id'],
        'publicOrderNumber' => ($row['public_order_number'] ?? '') ?: $row['id'],
        'userId' => (int)$row['user_id'],
        'status' => $row['status'],
        'previousStatus' => $row['previous_status'] ?? null,
        'statusVersion' => (int)($row['status_version'] ?? 1),
        'statusUpdatedAt' => ($row['status_updated_at'] ?? '') ?: $row['created_at'],
        'updatedAt' => ($row['status_updated_at'] ?? '') ?: $row['created_at'],
        'paymentMethod' => $row['payment_method'],
        'subtotalKurus' => (int)$row['subtotal_kurus'],
        'deliveryFeeKurus' => (int)$row['delivery_fee_kurus'],
        'discountKurus' => (int)($row['discount_kurus'] ?? 0),
        'depositKurus' => (int)($row['deposit_kurus'] ?? 0),
        'totalKurus' => (int)$row['total_kurus'],
        'deliveryNote' => $row['delivery_note'],
        'waterExchangeEnabled' => (bool)$row['water_exchange_enabled'],
        'emptyCarboyCount' => (int)$row['empty_carboy_count'],
        'createdAt' => $row['created_at'],
        'address' => $address,
        'deliveryAddress' => $address,
        'items' => $items,
        'deliveryMode' => $row['delivery_mode'],
        'deliverySlot' => $slot ? ['id' => (int)$row['delivery_slot_id'], 'label' => $slot['label'], 'startsAt' => $slot['starts_at'], 'endsAt' => $slot['ends_at']] : null,
    ];
    if (!empty($row['user_name'])) $out['user'] = ['name' => $row['user_name'], 'phone' => $row['user_phone']];
    return $out;
}

function touch_order_status(string $orderId, ?string $previous, string $status, string $changedBy, string $note = ''): string {
    $updatedAt = now_iso();
    q('UPDATE orders SET previous_status = ?, status_version = COALESCE(status_version, 0) + 1, status_updated_at = ? WHERE id = ?', [$previous, $updatedAt, $orderId]);
    q('INSERT INTO order_status_history (order_id, old_status, new_status, status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?)', [$orderId, $previous, $status, $status, $changedBy ?: 'system', $note]);
    return $updatedAt;
}

function address_payload(array $body): array {
    $address = [
        'title' => clean(bval($body,'title'), 80),
        'city' => clean(bval($body,'city'), 80),
        'district' => clean(bval($body,'district'), 80),
        'neighborhood' => clean(bval($body,'neighborhood'), 100),
        'full_address' => clean(bval($body,'fullAddress', bval($body,'full_address')), 500),
        'building' => clean(bval($body,'building'), 20),
        'apartment' => clean(bval($body,'apartment'), 20),
        'zip' => clean(bval($body,'zip'), 12),
        'phone' => clean(bval($body,'phone'), 30),
        'floor' => clean(bval($body,'floor'), 20),
        'courier_note' => clean(bval($body,'courierNote', bval($body,'courier_note')), 300),
    ];
    $optional = ['zip','floor','courier_note'];
    $missing = [];
    foreach ($address as $k => $v) {
        if (in_array($k, $optional, true)) continue;
        if ($v === '' ) $missing[] = $k;
    }
    return ['address' => $address, 'missing' => $missing];
}

// ================= SMS DOĞRULAMA (Netgsm OTP) =================
// Ayarlar data/sms-config.php dosyasından okunur (data/ klasörü dışarıya kapalıdır).
// mode: 'off'  = SMS doğrulaması kapalı (eski davranış)
//       'test' = SMS gönderilmez, kod ekranda gösterilir (deneme için)
//       'live' = Netgsm üzerinden gerçek SMS gönderilir
function sms_config(): array {
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $defaults = [
        'mode' => 'off', 'usercode' => '', 'password' => '', 'msgheader' => '', 'appname' => '',
        'api_url' => 'https://api.netgsm.com.tr/sms/send/otp',
        'code_ttl' => 180, 'resend_wait' => 60, 'max_per_phone_hour' => 5, 'max_per_ip_hour' => 10, 'max_attempts' => 5,
    ];
    $file = __DIR__ . '/data/sms-config.php';
    $loaded = is_file($file) ? (include $file) : [];
    $cfg = array_merge($defaults, is_array($loaded) ? $loaded : []);
    if (!in_array($cfg['mode'], ['off', 'test', 'live'], true)) $cfg['mode'] = 'off';
    foreach (['code_ttl', 'resend_wait', 'max_per_phone_hour', 'max_per_ip_hour', 'max_attempts'] as $k) $cfg[$k] = max(1, (int)$cfg[$k]);
    return $cfg;
}
function sms_enabled(): bool { return sms_config()['mode'] !== 'off'; }
function ensure_sms_schema(): void {
    static $done = false;
    if ($done) return;
    $done = true;
    db()->exec('CREATE TABLE IF NOT EXISTS sms_verifications (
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
    )');
    db()->exec('CREATE INDEX IF NOT EXISTS idx_sms_verifications_phone ON sms_verifications (phone, created_at)');
    db()->exec('CREATE INDEX IF NOT EXISTS idx_sms_verifications_ip ON sms_verifications (ip, created_at)');
    $cols = array_column(all('PRAGMA table_info(users)'), 'name');
    if (!in_array('phone_verified_at', $cols, true)) db()->exec('ALTER TABLE users ADD COLUMN phone_verified_at TEXT');
}
// Türkiye cep numarasını 5XXXXXXXXX biçimine getirir; geçersizse null
function normalize_tr_mobile($v): ?string {
    $d = preg_replace('/\D+/', '', (string)$v);
    if (strlen($d) === 12 && str_starts_with($d, '90')) $d = substr($d, 2);
    if (strlen($d) === 11 && str_starts_with($d, '0')) $d = substr($d, 1);
    return preg_match('/^5\d{9}$/', $d) ? $d : null;
}
function mask_phone(string $p): string { return '0' . substr($p, 0, 3) . ' *** ** ' . substr($p, -2); }
function sms_code_hash(string $publicId, string $code): string { return hash('sha256', $publicId . '|' . $code); }

function netgsm_send_otp(string $phone, string $message): array {
    $cfg = sms_config();
    if ($cfg['usercode'] === '' || $cfg['password'] === '' || $cfg['msgheader'] === '') {
        return ['ok' => false, 'error' => 'SMS ayarları eksik (kullanıcı adı, şifre veya başlık).', 'code' => 'config'];
    }
    $x = fn($s) => htmlspecialchars((string)$s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    $xml = '<?xml version="1.0" encoding="UTF-8"?>'
        . '<mainbody><header>'
        . '<usercode>' . $x($cfg['usercode']) . '</usercode>'
        . '<password>' . $x($cfg['password']) . '</password>'
        . '<msgheader>' . $x($cfg['msgheader']) . '</msgheader>'
        . ($cfg['appname'] !== '' ? '<appname>' . $x($cfg['appname']) . '</appname>' : '')
        . '</header><body>'
        . '<msg><![CDATA[' . $message . ']]></msg>'
        . '<no>' . $x($phone) . '</no>'
        . '</body></mainbody>';
    $response = false;
    if (function_exists('curl_init')) {
        $ch = curl_init($cfg['api_url']);
        curl_setopt_array($ch, [
            CURLOPT_POST => true, CURLOPT_POSTFIELDS => $xml, CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => ['Content-Type: text/xml; charset=UTF-8'],
            CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => 20,
        ]);
        $response = curl_exec($ch);
        if ($response === false) error_log('Netgsm curl hatası: ' . curl_error($ch));
        curl_close($ch);
    } else {
        $ctx = stream_context_create(['http' => ['method' => 'POST', 'header' => "Content-Type: text/xml; charset=UTF-8\r\n", 'content' => $xml, 'timeout' => 20]]);
        $response = @file_get_contents($cfg['api_url'], false, $ctx);
    }
    if ($response === false || trim((string)$response) === '') {
        return ['ok' => false, 'error' => 'SMS servisine ulaşılamadı. Lütfen biraz sonra tekrar deneyin.', 'code' => 'network'];
    }
    $response = trim((string)$response);
    $code = null;
    if (preg_match('/<code>\s*(\d+)\s*<\/code>/i', $response, $m)) $code = $m[1];
    elseif (preg_match('/^(\d+)/', $response, $m)) $code = $m[1];
    $jobId = preg_match('/<jobID>\s*([^<\s]+)/i', $response, $m) ? $m[1] : (preg_match('/^0+\s+(\S+)/', $response, $m) ? $m[1] : '');
    if ($code !== null && (int)$code === 0) return ['ok' => true, 'jobId' => $jobId];
    $known = [
        '20' => 'mesaj metni hatalı veya çok uzun',
        '30' => 'Netgsm kullanıcı adı/şifre hatalı, API izni yok ya da sunucu IP adresine izin verilmemiş',
        '40' => 'SMS başlığı (gönderici adı) sistemde tanımlı değil',
        '41' => 'SMS başlığı bu hizmet için tanımlı değil',
        '50' => 'bu numaraya gönderim yapılamıyor',
        '60' => 'hesapta OTP SMS paketi tanımlı değil',
        '70' => 'istek parametreleri hatalı',
        '80' => 'gönderim sınırı aşıldı',
        '85' => 'aynı numaraya çok sık gönderim yapıldı',
        '100' => 'Netgsm sistem hatası',
    ];
    $reason = $known[(string)$code] ?? 'bilinmeyen hata';
    error_log('Netgsm OTP hatası: kod=' . ($code ?? '?') . ' (' . $reason . ') yanıt=' . mb_substr($response, 0, 200));
    return ['ok' => false, 'error' => 'SMS gönderilemedi (Netgsm hata kodu: ' . ($code ?? '?') . ').', 'code' => (string)($code ?? '?')];
}

// Yeni doğrulama kodu üretir ve gönderir; limitleri uygular
function sms_start_verification(string $purpose, string $phone, ?int $userId, ?string $email): array {
    ensure_sms_schema();
    $cfg = sms_config();
    $now = time();
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
    $last = one('SELECT created_at FROM sms_verifications WHERE phone = ? ORDER BY created_at DESC LIMIT 1', [$phone]);
    if ($last && $now - (int)$last['created_at'] < $cfg['resend_wait']) {
        $wait = $cfg['resend_wait'] - ($now - (int)$last['created_at']);
        send_error(429, "Yeni kod isteyebilmek için {$wait} saniye bekleyin.", ['reason' => 'wait', 'retryAfter' => $wait]);
    }
    $perPhone = (int)one('SELECT COUNT(*) AS c FROM sms_verifications WHERE phone = ? AND created_at > ?', [$phone, $now - 3600])['c'];
    if ($perPhone >= $cfg['max_per_phone_hour']) send_error(429, 'Bu numaraya çok fazla kod gönderildi. Lütfen 1 saat sonra tekrar deneyin.', ['reason' => 'limit']);
    if ($ip !== '') {
        $perIp = (int)one('SELECT COUNT(*) AS c FROM sms_verifications WHERE ip = ? AND created_at > ?', [$ip, $now - 3600])['c'];
        if ($perIp >= $cfg['max_per_ip_hour']) send_error(429, 'Çok fazla kod isteği yapıldı. Lütfen daha sonra tekrar deneyin.', ['reason' => 'limit']);
    }
    $code = str_pad((string)random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    $publicId = bin2hex(random_bytes(16));
    $jobId = '';
    if ($cfg['mode'] === 'live') {
        $result = netgsm_send_otp($phone, "MARJINAL MARKET dogrulama kodunuz: {$code}. Bu kodu kimseyle paylasmayin.");
        if (!$result['ok']) send_error(502, $result['error'], ['reason' => 'provider', 'providerCode' => $result['code']]);
        $jobId = $result['jobId'];
    }
    q('INSERT INTO sms_verifications (public_id, purpose, phone, user_id, email, code_hash, ip, provider_job_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$publicId, $purpose, $phone, $userId, $email, sms_code_hash($publicId, $code), $ip, $jobId, $now, $now + $cfg['code_ttl']]);
    $out = ['requiresVerification' => true, 'verificationId' => $publicId, 'maskedPhone' => mask_phone($phone), 'expiresIn' => $cfg['code_ttl'], 'resendAfter' => $cfg['resend_wait'], 'testMode' => $cfg['mode'] === 'test'];
    if ($cfg['mode'] === 'test') $out['testCode'] = $code;
    return $out;
}

// Kodu kontrol eder; hatalıysa deneme sayısını artırıp hata döner
function sms_check_code($publicId, $code, string $purpose): array {
    ensure_sms_schema();
    $cfg = sms_config();
    $row = one('SELECT * FROM sms_verifications WHERE public_id = ? AND purpose = ?', [clean($publicId, 64), $purpose]);
    if (!$row || $row['consumed_at']) send_error(400, 'Doğrulama oturumu bulunamadı. Lütfen yeni kod isteyin.', ['reason' => 'expired']);
    if (time() > (int)$row['expires_at']) send_error(400, 'Kodun süresi doldu. Lütfen yeni kod isteyin.', ['reason' => 'expired']);
    if ((int)$row['attempts'] >= $cfg['max_attempts']) send_error(429, 'Çok fazla hatalı deneme yapıldı. Lütfen yeni kod isteyin.', ['reason' => 'locked']);
    $code = preg_replace('/\D+/', '', (string)$code);
    if (strlen($code) !== 6 || !hash_equals((string)$row['code_hash'], sms_code_hash((string)$row['public_id'], $code))) {
        q('UPDATE sms_verifications SET attempts = attempts + 1 WHERE id = ?', [(int)$row['id']]);
        $left = $cfg['max_attempts'] - (int)$row['attempts'] - 1;
        if ($left <= 0) send_error(429, 'Kod hatalı. Deneme hakkınız bitti, lütfen yeni kod isteyin.', ['reason' => 'locked']);
        send_error(400, "Kod hatalı. {$left} deneme hakkınız kaldı.", ['reason' => 'wrong', 'attemptsLeft' => $left]);
    }
    return $row;
}
// Kodu tek kullanımlık olarak işaretler (aynı kodla ikinci kez işlem yapılamaz)
function sms_consume(array $row): void {
    $st = q('UPDATE sms_verifications SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL', [time(), (int)$row['id']]);
    if ($st->rowCount() !== 1) send_error(400, 'Bu kod zaten kullanıldı. Lütfen yeni kod isteyin.', ['reason' => 'expired']);
}

// ================= ROUTER =================
send_no_store_headers();
$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'OPTIONS') { http_response_code(204); exit; }

$uri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '/';
// /api öneki (API_ROUTE hem rewrite ile, hem de doğrudan gelebilir)
$path = $uri;
if (isset($_GET['__api_path'])) { $path = '/api/' . ltrim($_GET['__api_path'], '/'); }
$path = preg_replace('#/+#', '/', $path);
$path = rtrim($path, '/');
if ($path === '') $path = '/';

$Q = $_GET;

function route_match(string $pattern, string $path, array &$params): bool {
    $regex = '#^' . preg_replace('#:([a-zA-Z_]+)#', '(?P<$1>[^/]+)', $pattern) . '$#';
    if (preg_match($regex, $path, $m)) {
        foreach ($m as $k => $v) if (!is_int($k)) $params[$k] = urldecode($v);
        return true;
    }
    return false;
}

$params = [];
$M = function (string $verb, string $pat) use (&$params, $method, $path): bool {
    return $method === $verb && route_match($pat, $path, $params);
};

try {

if ($M('GET', '/api/health')) {
    json_out(200, ['ok' => true, 'service' => 'marjinal-market', 'time' => now_iso()]);
}

// ---- Realtime (SSE, DB-polling) ----
if ($M('GET', '/api/realtime/events')) {
    $session = get_session('admin') ?: get_session('user');
    if (!$session || !in_array($session['role'], ['user','admin'], true)) {
        send_error(401, 'Gerçek zamanlı bağlantı için giriş yapmanız gerekiyor.');
    }
    while (ob_get_level() > 0) { @ob_end_clean(); }
    header('Content-Type: text/event-stream; charset=utf-8');
    header('Cache-Control: no-cache');
    header('X-Accel-Buffering: no');
    @set_time_limit(0);
    ignore_user_abort(false);
    echo ": connected\n\n"; @flush();
    $role = $session['role'];
    $uid = (int)($session['user_id'] ?? 0);
    // Başlangıç referansı: mevcut son history id
    $lastHistId = (int)(one('SELECT COALESCE(MAX(id),0) AS m FROM order_status_history')['m'] ?? 0);
    $lastOrderRowid = (int)(one('SELECT COALESCE(MAX(rowid),0) AS m FROM orders')['m'] ?? 0);
    $start = time();
    $maxSeconds = 25; // proxy timeout'larına karşı kısa tut; EventSource yeniden bağlanır
    while (true) {
        if (connection_aborted()) break;
        if (time() - $start > $maxSeconds) break;
        // Durum değişiklikleri
        $hist = all('SELECT h.id, h.order_id, h.old_status, h.new_status, h.status, h.changed_by, o.user_id, o.public_order_number, o.status_version, o.status_updated_at FROM order_status_history h JOIN orders o ON o.id = h.order_id WHERE h.id > ? ORDER BY h.id', [$lastHistId]);
        foreach ($hist as $h) {
            $lastHistId = max($lastHistId, (int)$h['id']);
            $visible = ($role === 'admin') || ($role === 'user' && (int)$h['user_id'] === $uid);
            if (!$visible) continue;
            $payload = [
                'event' => 'order.status.updated',
                'orderId' => $h['order_id'],
                'orderNumber' => $h['public_order_number'] ?: $h['order_id'],
                'userId' => (int)$h['user_id'],
                'status' => $h['status'] ?: $h['new_status'],
                'previousStatus' => $h['old_status'],
                'updatedAt' => $h['status_updated_at'],
                'version' => (int)$h['status_version'],
                'changedBy' => $h['changed_by'] ?: 'system',
            ];
            echo "event: order.status.updated\n" . 'data: ' . json_encode($payload, JSON_UNESCAPED_UNICODE) . "\n\n";
            @flush();
        }
        // Yeni siparişler (sadece admin)
        if ($role === 'admin') {
            $newOrders = all('SELECT id, public_order_number, user_id, status, total_kurus, created_at, status_version, status_updated_at, rowid FROM orders WHERE rowid > ? ORDER BY rowid', [$lastOrderRowid]);
            foreach ($newOrders as $o) {
                $lastOrderRowid = max($lastOrderRowid, (int)$o['rowid']);
                $payload = ['event' => 'order.created', 'order' => [
                    'id' => $o['id'], 'orderNumber' => $o['public_order_number'] ?: $o['id'], 'userId' => (int)$o['user_id'],
                    'status' => $o['status'], 'totalKurus' => (int)$o['total_kurus'], 'createdAt' => $o['created_at'], 'version' => (int)$o['status_version'],
                ], 'version' => (int)($o['status_version'] ?: 1)];
                echo "event: order.created\n" . 'data: ' . json_encode($payload, JSON_UNESCAPED_UNICODE) . "\n\n";
                @flush();
            }
        }
        echo ": hb\n\n"; @flush();
        usleep(2000000); // 2 sn
    }
    exit;
}

if ($M('GET', '/api/products')) {
    $where = ['available = 1']; $p = [];
    $service = clean(bval($Q,'service'), 20); $category = clean(bval($Q,'category'), 80);
    $brand = clean(bval($Q,'brand'), 80); $size = clean(bval($Q,'size'), 40); $query = clean(bval($Q,'query'), 120);
    if ($service) { $where[]='service = ?'; $p[]=$service; }
    if ($category) { $where[]='category_slug = ?'; $p[]=$category; }
    if ($brand) { $where[]='brand = ?'; $p[]=$brand; }
    if ($size) { $where[]='size = ?'; $p[]=$size; }
    if ($query) { $where[]='(id LIKE ? OR name LIKE ? OR brand LIKE ? OR description LIKE ?)'; $l="%$query%"; array_push($p,$l,$l,$l,$l); }
    $rows = all('SELECT * FROM products WHERE ' . implode(' AND ', $where) . ' ORDER BY service, name', $p);
    json_out(200, ['products' => array_map('public_product', $rows)]);
}

if ($M('GET', '/api/catalog-options')) {
    $service = clean(bval($Q,'service'), 20);
    $clause = $service ? 'WHERE service = ? AND active = 1' : 'WHERE active = 1';
    $p = $service ? [$service] : [];
    json_out(200, [
        'categories' => all("SELECT name, slug, service FROM categories $clause ORDER BY sort_order, name", $p),
        'brands' => all("SELECT name, service FROM brands $clause ORDER BY name", $p),
    ]);
}

if ($M('GET', '/api/delivery-slots')) {
    json_out(200, ['slots' => all('SELECT id, label, starts_at AS startsAt, ends_at AS endsAt FROM delivery_slots WHERE active = 1 ORDER BY starts_at')]);
}

if ($M('GET', '/api/categories')) {
    $service = clean(bval($Q,'service'), 20);
    $rows = $service
        ? all('SELECT c.*, COUNT(CASE WHEN p.available = 1 THEN 1 END) AS product_count FROM categories c LEFT JOIN products p ON (p.category_id = c.id OR p.category_slug = c.slug) WHERE c.service = ? AND c.active = 1 GROUP BY c.id ORDER BY c.sort_order, c.name', [$service])
        : all('SELECT c.*, COUNT(CASE WHEN p.available = 1 THEN 1 END) AS product_count FROM categories c LEFT JOIN products p ON (p.category_id = c.id OR p.category_slug = c.slug) WHERE c.active = 1 GROUP BY c.id ORDER BY c.sort_order, c.name');
    json_out(200, ['categories' => array_map('category_view', $rows)]);
}

if ($M('GET', '/api/settings')) {
    $rows = all('SELECT key, value FROM settings ORDER BY key');
    $out = []; foreach ($rows as $r) $out[$r['key']] = $r['value'];
    json_out(200, ['settings' => (object)$out]);
}

// ---------- CART ----------
if ($M('GET', '/api/cart')) { $s = require_user(); json_out(200, ['cart' => public_cart((int)$s['user_id'])]); }
if ($M('PUT', '/api/cart')) {
    $s = require_user(); $body = body_data();
    $items = is_array(bval($body,'items')) ? $body['items'] : [];
    $req = [];
    foreach ($items as $it) {
        $pid = clean(bval($it,'productId'), 120); $qty = bval($it,'quantity');
        if (!$pid || !is_numeric($qty) || (int)$qty != $qty || (int)$qty < 1 || (int)$qty > 99) send_error(400, 'Sepette geçersiz ürün adedi var.');
        $req[] = ['productId'=>$pid, 'quantity'=>(int)$qty];
    }
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $cart = get_or_create_cart((int)$s['user_id']);
        foreach ($req as $it) {
            $pr = one('SELECT * FROM products WHERE id = ?', [$it['productId']]);
            if (!$pr || !$pr['available'] || ((int)$pr['stock_count'] - (int)$pr['stock_reserved']) < $it['quantity']) throw new Exception('STOCK:'.$it['productId']);
        }
        q('DELETE FROM cart_items WHERE cart_id = ?', [$cart['id']]);
        foreach ($req as $it) q('INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)', [$cart['id'], $it['productId'], $it['quantity']]);
        q("UPDATE carts SET updated_at = datetime('now') WHERE id = ?", [$cart['id']]);
        $pdo->commit();
    } catch (Exception $e) {
        $pdo->rollBack();
        if (str_starts_with($e->getMessage(), 'STOCK:')) send_error(409, 'Ürünlerden biri stokta değil veya istenen adetten az stok var.');
        throw $e;
    }
    json_out(200, ['cart' => public_cart((int)$s['user_id'])]);
}
if ($M('DELETE', '/api/cart')) {
    $s = require_user(); $cart = get_or_create_cart((int)$s['user_id']);
    q('DELETE FROM cart_items WHERE cart_id = ?', [$cart['id']]);
    json_out(200, ['cart' => public_cart((int)$s['user_id'])]);
}

// ---------- AUTH ----------
if ($M('POST', '/api/auth/register')) {
    $body = body_data();
    $name = clean(bval($body,'name'), 100); $em = email_norm(bval($body,'email')); $phone = clean(bval($body,'phone'), 30); $password = (string)bval($body,'password','');
    if (mb_strlen($name) < 2 || !valid_email($em) || mb_strlen($phone) < 7 || strlen($password) < 8) send_error(400, 'Ad, geçerli e-posta, telefon ve en az 8 karakterli şifre gereklidir.');
    $ap = address_payload(is_array(bval($body,'address')) ? $body['address'] : []);
    if ($ap['missing']) send_error(400, 'Teslimat adresinin tüm zorunlu alanlarını doldurun.', $ap['missing']);
    // SMS doğrulaması: önce kod gönderilir, kod doğrulanınca hesap oluşturulur
    $smsRow = null;
    if (sms_enabled()) {
        ensure_sms_schema();
        $mobile = normalize_tr_mobile($phone);
        if (!$mobile) send_error(400, 'Lütfen geçerli bir cep telefonu numarası girin (5XX XXX XX XX).');
        if (one('SELECT id FROM users WHERE email = ?', [$em])) send_error(409, 'Bu e-posta ile kayıtlı bir hesap zaten var.');
        $verificationId = (string)bval($body, 'verificationId', '');
        if ($verificationId === '') json_out(202, sms_start_verification('register', $mobile, null, $em));
        $smsRow = sms_check_code($verificationId, bval($body, 'smsCode', ''), 'register');
        if ($smsRow['phone'] !== $mobile || $smsRow['email'] !== $em) send_error(400, 'Telefon veya e-posta değişti. Lütfen yeni kod isteyin.', ['reason' => 'expired']);
    }
    $pdo = db();
    $pdo->beginTransaction();
    try {
        if ($smsRow) sms_consume($smsRow);
        q('INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?)', [$name, $em, $phone, password_hash($password, PASSWORD_BCRYPT)]);
        $userId = (int)lastId();
        if ($smsRow) q('UPDATE users SET phone_verified_at = ? WHERE id = ?', [now_iso(), $userId]);
        $a = $ap['address'];
        q('INSERT INTO addresses (user_id, title, city, district, neighborhood, full_address, building, apartment, zip, phone, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)',
            [$userId, $a['title'], $a['city'], $a['district'], $a['neighborhood'], $a['full_address'], $a['building'], $a['apartment'], $a['zip'], $a['phone'] ?: $phone]);
        $addressId = (int)lastId();
        $pdo->commit();
    } catch (PDOException $e) {
        $pdo->rollBack();
        if (stripos($e->getMessage(), 'UNIQUE') !== false) send_error(409, 'Bu e-posta ile kayıtlı bir hesap zaten var.');
        send_error(500, 'Kayıt sırasında sunucu hatası oluştu.');
    }
    start_session_for('user', $userId);
    json_out(201, ['user' => ['id' => $userId, 'name' => $name, 'email' => $em, 'phone' => $phone, 'addressId' => $addressId]]);
}
if ($M('POST', '/api/auth/login')) {
    $body = body_data();
    $em = email_norm(bval($body,'email')); $password = (string)bval($body,'password','');
    if (sms_enabled()) ensure_sms_schema();
    $user = one('SELECT * FROM users WHERE email = ?', [$em]);
    if (!$user) send_error(404, 'Böyle bir hesap yok. Lütfen kayıt olun.');
    $hash = (string)$user['password_hash'];
    $ok = (str_starts_with($hash, '$2y$') || str_starts_with($hash, '$2a$') || str_starts_with($hash, '$argon'))
        ? password_verify($password, $hash) : false;
    if (!$ok) send_error(401, 'E-posta veya şifre hatalı.');
    // Telefonu daha önce doğrulanmamış kullanıcıdan bir kez SMS kodu istenir; sonra bir daha sorulmaz
    if (sms_enabled() && empty($user['phone_verified_at'])) {
        $verificationId = (string)bval($body, 'verificationId', '');
        if ($verificationId === '') {
            $mobile = normalize_tr_mobile($user['phone'] ?? '');
            if (!$mobile) send_error(400, 'Hesabınızdaki telefon numarası geçersiz olduğu için doğrulama kodu gönderilemedi. Lütfen bizimle iletişime geçin.');
            json_out(202, sms_start_verification('login', $mobile, (int)$user['id'], $em));
        }
        $smsRow = sms_check_code($verificationId, bval($body, 'smsCode', ''), 'login');
        if ((int)$smsRow['user_id'] !== (int)$user['id']) send_error(400, 'Doğrulama bilgileri eşleşmiyor. Lütfen yeni kod isteyin.', ['reason' => 'expired']);
        sms_consume($smsRow);
        q('UPDATE users SET phone_verified_at = ? WHERE id = ?', [now_iso(), (int)$user['id']]);
    }
    start_session_for('user', (int)$user['id']);
    json_out(200, ['user' => ['id' => (int)$user['id'], 'name' => $user['name'], 'email' => $user['email'], 'phone' => $user['phone']]]);
}
if ($M('POST', '/api/auth/logout')) { clear_session('user'); json_out(200, ['ok' => true]); }
if ($M('GET', '/api/me')) { $s = require_user(); json_out(200, ['user' => public_user($s)]); }

// ---------- ADDRESSES ----------
if ($M('GET', '/api/addresses')) { $s = require_user(); json_out(200, ['addresses' => public_user($s)['addresses']]); }
if ($M('POST', '/api/addresses')) {
    $s = require_user(); $ap = address_payload(body_data());
    if ($ap['missing']) send_error(400, 'Teslimat adresinin tüm zorunlu alanlarını doldurun.', $ap['missing']);
    $a = $ap['address'];
    $has = one('SELECT 1 AS x FROM addresses WHERE user_id = ? LIMIT 1', [$s['user_id']]);
    q('INSERT INTO addresses (user_id, title, city, district, neighborhood, full_address, building, apartment, zip, phone, floor, courier_note, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$s['user_id'], $a['title'], $a['city'], $a['district'], $a['neighborhood'], $a['full_address'], $a['building'], $a['apartment'], $a['zip'], $a['phone'] ?: $s['phone'], $a['floor'], $a['courier_note'], $has ? 0 : 1]);
    $id = (int)lastId();
    json_out(201, array_merge(['id' => $id], $a, ['fullAddress' => $a['full_address'], 'isDefault' => !$has]));
}
if ($M('PATCH', '/api/addresses/:id/default')) {
    $s = require_user(); $id = (int)$params['id'];
    if (!one('SELECT id FROM addresses WHERE id = ? AND user_id = ?', [$id, $s['user_id']])) send_error(404, 'Adres bulunamadı.');
    $pdo = db(); $pdo->beginTransaction();
    q('UPDATE addresses SET is_default = 0 WHERE user_id = ?', [$s['user_id']]);
    q('UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?', [$id, $s['user_id']]);
    $pdo->commit();
    json_out(200, ['ok' => true]);
}
if ($M('PATCH', '/api/addresses/:id')) {
    $s = require_user(); $ap = address_payload(body_data());
    if ($ap['missing']) send_error(400, 'Teslimat adresinin zorunlu alanlarını doldurun.', $ap['missing']);
    $a = $ap['address'];
    $st = q('UPDATE addresses SET title = ?, city = ?, district = ?, neighborhood = ?, full_address = ?, building = ?, apartment = ?, zip = ?, phone = ?, floor = ?, courier_note = ? WHERE id = ? AND user_id = ?',
        [$a['title'], $a['city'], $a['district'], $a['neighborhood'], $a['full_address'], $a['building'], $a['apartment'], $a['zip'], $a['phone'] ?: $s['phone'], $a['floor'], $a['courier_note'], (int)$params['id'], $s['user_id']]);
    if ($st->rowCount() === 0) send_error(404, 'Adres bulunamadı.');
    json_out(200, ['ok' => true]);
}
if ($M('DELETE', '/api/addresses/:id')) {
    $s = require_user(); $id = (int)$params['id'];
    $address = one('SELECT id, is_default AS isDefault FROM addresses WHERE id = ? AND user_id = ?', [$id, $s['user_id']]);
    if (!$address) send_error(404, 'Adres bulunamadı.');
    $pdo = db(); $pdo->beginTransaction();
    q('DELETE FROM addresses WHERE id = ? AND user_id = ?', [$id, $s['user_id']]);
    if ($address['isDefault']) q('UPDATE addresses SET is_default = 1 WHERE id = (SELECT id FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1)', [$s['user_id']]);
    $pdo->commit();
    json_out(200, ['ok' => true]);
}

// ---------- ORDERS (user) ----------
if ($M('POST', '/api/orders')) {
    $s = require_user(); $body = body_data();
    $addressId = (int)bval($body,'addressId',0);
    $deliveryMode = in_array(clean(bval($body,'deliveryMode'),20), ['now','scheduled'], true) ? clean(bval($body,'deliveryMode'),20) : 'now';
    $paymentMethod = clean(bval($body,'paymentMethod'), 40);
    $rawItems = is_array(bval($body,'items')) ? $body['items'] : [];
    if ($addressId <= 0) send_error(422, 'Geçerli bir teslimat adresi seçmelisiniz.');
    if ($paymentMethod !== 'cash_on_delivery') send_error(422, 'Geçerli bir ödeme yöntemi seçmelisiniz.');
    if (is_array(bval($body,'items')) && count($rawItems) === 0) send_error(422, 'Sepet boş olamaz.');
    $items = [];
    foreach ($rawItems as $it) {
        $pid = clean(bval($it,'productId'),120); $qty = bval($it,'quantity');
        if (!$pid || !is_numeric($qty) || (int)$qty != $qty || (int)$qty < 1 || (int)$qty > 99) send_error(422, 'Sepet ürünleri geçersiz.');
        $items[] = ['productId'=>$pid, 'quantity'=>(int)$qty];
    }
    $serverCart = public_cart((int)$s['user_id']);
    $requested = count($items) ? $items : array_map(fn($i)=>['productId'=>$i['productId'],'quantity'=>$i['quantity']], $serverCart['items']);
    if (!count($requested)) send_error(422, 'Sepet boş olamaz.');
    $note = clean(bval($body,'deliveryNote'), 500);
    $exchange = is_array(bval($body,'waterExchange')) ? $body['waterExchange'] : [];
    $emptyCarboy = max(0, min(20, (int)bval($exchange,'emptyCarboyCount',0)));
    $deliverySlotId = bval($body,'deliverySlotId') ? (int)$body['deliverySlotId'] : null;
    $address = one('SELECT id, city, district, neighborhood, full_address, building, floor, apartment, phone, courier_note FROM addresses WHERE id = ? AND user_id = ?', [$addressId, $s['user_id']]);
    if (!$address) send_error(403, 'Teslimat adresi hesabınıza ait değil.');

    $pdo = db(); $pdo->beginTransaction();
    try {
        $lines = [];
        foreach ($requested as $it) {
            $pr = one('SELECT * FROM products WHERE id = ?', [$it['productId']]);
            if (!$pr || !$pr['available']) throw new Exception('UNAVAILABLE:'.$it['productId']);
            if (((int)$pr['stock_count'] - (int)$pr['stock_reserved']) < $it['quantity']) throw new Exception('STOCK:'.$it['productId']);
            $lines[] = ['product'=>$pr, 'quantity'=>$it['quantity']];
        }
        $subtotal = 0; foreach ($lines as $l) $subtotal += (int)$l['product']['price_kurus'] * $l['quantity'];
        $zone = null;
        foreach (all('SELECT * FROM service_zones WHERE active = 1') as $z) {
            if (normalize_text($z['city']) === normalize_text($address['city'])
                && normalize_text($z['district']) === normalize_text($address['district'])
                && normalize_text($z['neighborhood']) === normalize_text($address['neighborhood'])) { $zone = $z; break; }
        }
        if (!$zone) $zone = ['delivery_fee_kurus'=>0, 'minimum_cart_kurus'=>0, 'immediate_delivery'=>1];
        if ($subtotal < (int)$zone['minimum_cart_kurus']) throw new Exception('MINIMUM_CART');
        if ($deliveryMode === 'now' && !$zone['immediate_delivery']) throw new Exception('SCHEDULED_ONLY');
        if ($deliveryMode === 'scheduled' && (!$deliverySlotId || !one('SELECT id FROM delivery_slots WHERE id = ? AND active = 1', [$deliverySlotId]))) throw new Exception('INVALID_SLOT');
        $deliveryFee = (int)$zone['delivery_fee_kurus'];
        $orderId = 'IBO-' . gmdate('Ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));
        if (one('SELECT id FROM orders WHERE public_order_number = ?', [$orderId])) throw new Exception('DUPLICATE_ORDER_NUMBER');
        q('INSERT INTO orders (id, public_order_number, user_id, address_id, status, payment_method, subtotal_kurus, delivery_fee_kurus, discount_kurus, deposit_kurus, total_kurus, delivery_note, water_exchange_enabled, empty_carboy_count, delivery_mode, delivery_slot_id, address_city_snapshot, address_district_snapshot, address_neighborhood_snapshot, address_full_snapshot, address_building_snapshot, address_floor_snapshot, address_apartment_snapshot, address_phone_snapshot, address_note_snapshot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$orderId, $orderId, $s['user_id'], $addressId, 'pending_admin_review', $paymentMethod, $subtotal, $deliveryFee, 0, 0, $subtotal + $deliveryFee, $note, !empty($exchange['enabled']) ? 1 : 0, $emptyCarboy, $deliveryMode, $deliverySlotId,
             $address['city'], $address['district'], $address['neighborhood'], $address['full_address'], $address['building'], $address['floor'], $address['apartment'], $address['phone'], $address['courier_note']]);
        q('UPDATE orders SET status_updated_at = ? WHERE id = ?', [now_iso(), $orderId]);
        foreach ($lines as $l) {
            $pr = $l['product']; $qty = $l['quantity'];
            q('INSERT INTO order_items (order_id, product_id, name_snapshot, product_name_snapshot, category_snapshot, unit_text_snapshot, unit_price_kurus, unit_price_kurus_snapshot, line_total_kurus, image_url_snapshot, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$orderId, $pr['id'], $pr['name'], $pr['name'], $pr['category_slug'], $pr['unit_text'], $pr['price_kurus'], $pr['price_kurus'], (int)$pr['price_kurus'] * $qty, $pr['image_url'] ?: '', $qty]);
            $st = q('UPDATE products SET stock_reserved = stock_reserved + ? WHERE id = ? AND stock_count - stock_reserved >= ?', [$qty, $pr['id'], $qty]);
            if ($st->rowCount() === 0) throw new Exception('STOCK:'.$pr['id']);
            add_inventory_movement($pr['id'], 'reservation', $qty, (int)$pr['stock_count'], (int)$pr['stock_count'], 'order', $orderId, 'Sipariş admin onayı bekliyor.', (string)$s['user_id']);
        }
        q('INSERT INTO order_status_history (order_id, old_status, new_status, status, changed_by, note) VALUES (?, ?, ?, ?, ?, ?)', [$orderId, null, 'pending_admin_review', 'pending_admin_review', (string)$s['user_id'], 'Sipariş admin onayı bekliyor.']);
        $cart = get_or_create_cart((int)$s['user_id']);
        q('DELETE FROM cart_items WHERE cart_id = ?', [$cart['id']]);
        $pdo->commit();
        json_out(201, ['order' => ['id' => $orderId, 'status' => 'pending_admin_review', 'paymentMethod' => $paymentMethod, 'subtotalKurus' => $subtotal, 'totalKurus' => $subtotal + $deliveryFee]]);
    } catch (Exception $e) {
        $pdo->rollBack();
        $m = $e->getMessage();
        if (str_starts_with($m, 'STOCK:')) send_error(409, 'Ürünlerden biri stokta kalmadı. Sepeti yenileyin.');
        if (str_starts_with($m, 'UNAVAILABLE:')) send_error(409, 'Bir ürün artık satılmıyor.');
        if ($m === 'MINIMUM_CART') send_error(400, 'Minimum sepet tutarına ulaşılmadı.');
        if ($m === 'SCHEDULED_ONLY') send_error(400, 'Bu bölgede hemen teslimat kapalı.');
        if ($m === 'INVALID_SLOT') send_error(400, 'Seçilen teslimat slotu artık kullanılamıyor.');
        if ($m === 'DUPLICATE_ORDER_NUMBER') send_error(409, 'Sipariş numarası çakıştı. Lütfen tekrar deneyin.');
        send_error(500, 'Sipariş oluşturulurken sunucu hatası oluştu.');
    }
}
if ($M('GET', '/api/orders/active')) {
    $s = require_user();
    $row = one(ORDER_JOIN . " WHERE o.user_id = ? AND o.status NOT IN ('delivered','rejected','cancelled') ORDER BY o.created_at DESC LIMIT 1", [$s['user_id']]);
    json_out(200, ['order' => $row ? order_view($row) : null]);
}
if ($M('GET', '/api/orders/:id/history')) {
    $s = require_user(); $orderId = clean($params['id'], 80);
    if (!one('SELECT id FROM orders WHERE id = ? AND user_id = ?', [$orderId, $s['user_id']])) send_error(404, 'Sipariş bulunamadı.');
    json_out(200, ['history' => all('SELECT status, old_status AS oldStatus, new_status AS newStatus, note, created_at AS createdAt FROM order_status_history WHERE order_id = ? ORDER BY id', [$orderId])]);
}
if ($M('GET', '/api/orders/:id')) {
    $s = require_user();
    $row = one(ORDER_JOIN . ' WHERE o.id = ? AND o.user_id = ?', [clean($params['id'],80), $s['user_id']]);
    if (!$row) send_error(404, 'Sipariş bulunamadı.');
    json_out(200, ['order' => order_view($row)]);
}
if ($M('GET', '/api/orders')) {
    $s = require_user();
    $page = max(1, (int)bval($Q,'page',1));
    $limit = min(50, max(1, (int)bval($Q,'limit',20)));
    $total = (int)(one('SELECT COUNT(*) AS c FROM orders WHERE user_id = ?', [$s['user_id']])['c'] ?? 0);
    $rows = all(ORDER_JOIN . ' WHERE o.user_id = ? ORDER BY o.created_at DESC, o.rowid DESC LIMIT ? OFFSET ?', [$s['user_id'], $limit, ($page-1)*$limit]);
    json_out(200, ['orders' => array_map('order_view', $rows), 'pagination' => ['page'=>$page,'limit'=>$limit,'total'=>$total,'totalPages'=>(int)ceil($total/$limit),'hasNext'=>$page*$limit<$total,'hasPrevious'=>$page>1]]);
}

// ---------- ADMIN AUTH ----------
if ($M('POST', '/api/admin/login')) {
    global $CONFIG;
    $body = body_data();
    $em = email_norm(bval($body,'email')); $password = (string)bval($body,'password','');
    $adminUser = one('SELECT * FROM users WHERE email = ? AND active = 1', [$CONFIG['ADMIN_EMAIL']]);
    $matchesEnv = ($em === strtolower($CONFIG['ADMIN_EMAIL'])) && ($password === $CONFIG['ADMIN_PASSWORD']);
    $matchesDb = false;
    if ($adminUser) {
        $h = (string)$adminUser['password_hash'];
        if (str_starts_with($h, '$2y$') || str_starts_with($h, '$2a$') || str_starts_with($h, '$argon')) {
            $matchesDb = password_verify($password, $h) && ($em === strtolower($adminUser['email']));
        }
    }
    if (!$matchesEnv && !$matchesDb) send_error(401, 'Yönetici e-postası veya şifresi hatalı.');
    $sessionUser = $adminUser ?: one('SELECT * FROM users WHERE email = ?', [$CONFIG['ADMIN_EMAIL']]);
    start_session_for('admin', $sessionUser ? (int)$sessionUser['id'] : null);
    json_out(200, ['ok' => true]);
}
if ($M('POST', '/api/admin/logout')) { clear_session('admin'); json_out(200, ['ok' => true]); }
if ($M('GET', '/api/admin/me')) { require_admin(); json_out(200, ['ok' => true]); }

if ($M('GET', '/api/admin/dashboard')) {
    require_admin();
    $counts = all("SELECT status, COUNT(*) AS count FROM orders WHERE date(created_at) = date('now') GROUP BY status");
    $map = []; $today = 0; foreach ($counts as $c) { $map[$c['status']] = (int)$c['count']; $today += (int)$c['count']; }
    $revenue = (int)(one("SELECT COALESCE(SUM(total_kurus),0) AS t FROM orders WHERE date(created_at) = date('now') AND status != 'cancelled'")['t'] ?? 0);
    $lowStock = all('SELECT id, name, stock_count AS stockCount FROM products WHERE available = 1 AND stock_count <= 10 ORDER BY stock_count, name LIMIT 10');
    foreach ($lowStock as &$ls) $ls['stockCount'] = (int)$ls['stockCount']; unset($ls);
    json_out(200, ['metrics' => [
        'today' => $today,
        'received' => ($map['received'] ?? 0) + ($map['pending_admin_review'] ?? 0),
        'pendingReview' => $map['pending_admin_review'] ?? 0,
        'preparing' => $map['preparing'] ?? 0,
        'delivered' => $map['delivered'] ?? 0,
        'cancelled' => $map['cancelled'] ?? 0,
        'collectionKurus' => $revenue,
    ], 'lowStock' => $lowStock]);
}

if ($M('GET', '/api/admin/orders/:id/history')) {
    require_admin(); $orderId = clean($params['id'],80);
    if (!one('SELECT id FROM orders WHERE id = ?', [$orderId])) send_error(404, 'Sipariş bulunamadı.');
    json_out(200, ['history' => all('SELECT status, note, created_at AS createdAt FROM order_status_history WHERE order_id = ? ORDER BY id', [$orderId])]);
}
if ($M('PATCH', '/api/admin/orders/:id/approve')) {
    $s = require_admin(); $orderId = clean($params['id'],80);
    $r = change_order_approval($orderId, 'confirmed', $s, '');
    if (!$r['changed']) send_error(409, 'Sipariş admin onayı beklemiyor.');
    json_out(200, ['ok' => true, 'status' => 'confirmed']);
}
if ($M('PATCH', '/api/admin/orders/:id/reject')) {
    $s = require_admin(); $orderId = clean($params['id'],80);
    $reason = clean(bval(body_data(),'reason'), 500);
    $r = change_order_approval($orderId, 'rejected', $s, $reason);
    if (!$r['changed']) send_error(409, 'Sipariş admin onayı beklemiyor.');
    json_out(200, ['ok' => true, 'status' => 'rejected']);
}
if ($M('PATCH', '/api/admin/orders/:id/status')) {
    $s = require_admin();
    $allowed = ['confirmed','preparing','ready','out_for_delivery','delivered','cancelled'];
    $status = clean(bval(body_data(),'status'), 40);
    if (!in_array($status, $allowed, true)) send_error(400, 'Geçersiz sipariş durumu.');
    $orderId = clean($params['id'],80);
    $transitions = [
        'confirmed' => ['preparing','cancelled'],
        'preparing' => ['out_for_delivery','cancelled'],
        'out_for_delivery' => ['delivered','cancelled'],
    ];
    $pdo = db(); $pdo->beginTransaction();
    try {
        $prev = one('SELECT status FROM orders WHERE id = ?', [$orderId]);
        if (!$prev || !isset($transitions[$prev['status']]) || !in_array($status, $transitions[$prev['status']], true)) { $pdo->rollBack(); send_error(409, 'Sipariş durumu için geçersiz geçiş.'); }
        q('UPDATE orders SET status = ? WHERE id = ?', [$status, $orderId]);
        touch_order_status($orderId, $prev['status'], $status, $s['email'] ?: 'admin', 'Admin durum güncelledi.');
        q('INSERT INTO audit_logs (role, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', ['admin','status_update','order',$orderId]);
        $pdo->commit();
    } catch (Exception $e) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $e; }
    json_out(200, ['ok' => true, 'status' => $status]);
}
if ($M('GET', '/api/admin/orders/:id')) {
    require_admin(); $orderId = clean($params['id'],80);
    $row = one(ORDER_JOIN . ' WHERE o.id = ?', [$orderId]);
    if (!$row) send_error(404, 'Sipariş bulunamadı.');
    $history = all('SELECT status, old_status AS oldStatus, new_status AS newStatus, changed_by AS changedBy, note, created_at AS createdAt FROM order_status_history WHERE order_id = ? ORDER BY id', [$orderId]);
    json_out(200, ['order' => order_view($row), 'history' => $history]);
}
if ($M('GET', '/api/admin/orders')) {
    require_admin();
    $status = clean(bval($Q,'status'),40); $query = clean(bval($Q,'query'),120);
    $where = []; $p = [];
    if ($status) { $where[]='o.status = ?'; $p[]=$status; }
    if ($query) { $where[]='(o.id LIKE ? OR o.public_order_number LIKE ? OR u.name LIKE ? OR u.phone LIKE ?)'; $l="%$query%"; array_push($p,$l,$l,$l,$l); }
    $sql = ORDER_JOIN . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY o.created_at DESC, o.rowid DESC';
    json_out(200, ['orders' => array_map('order_view', all($sql, $p))]);
}

// ---------- ADMIN PRODUCTS ----------
if ($M('GET', '/api/admin/products/:id')) {
    require_admin();
    $row = one('SELECT * FROM products WHERE id = ?', [clean($params['id'],120)]);
    if (!$row) send_error(404, 'Ürün bulunamadı.');
    json_out(200, ['product' => public_product($row)]);
}
if ($M('GET', '/api/admin/products')) {
    require_admin();
    $query = clean(bval($Q,'query'),120); $service = clean(bval($Q,'service'),20);
    $where = []; $p = [];
    if ($query) { $where[]='(id LIKE ? OR name LIKE ? OR brand LIKE ? OR category_slug LIKE ?)'; $l="%$query%"; array_push($p,$l,$l,$l,$l); }
    if ($service) { $where[]='service = ?'; $p[]=$service; }
    $sql = 'SELECT * FROM products ' . ($where ? 'WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY name';
    json_out(200, ['products' => array_map('public_product', all($sql, $p))]);
}
if ($M('POST', '/api/admin/products')) {
    $s = require_admin(); $body = body_data();
    $product = [
        'id' => clean(bval($body,'id'),120), 'service' => clean(bval($body,'service'),20), 'name' => clean(bval($body,'name'),160),
        'brand' => clean(bval($body,'brand'),100), 'unitText' => clean(bval($body,'unitText'),80),
        'priceKurus' => bval($body,'priceKurus'), 'stockCount' => bval($body,'stockCount'),
        'category' => clean(bval($body,'category', bval($body,'categoryId')),80), 'size' => clean(bval($body,'size'),40),
        'description' => clean(bval($body,'description'),500), 'imageUrl' => clean(bval($body,'imageUrl'),500),
        'available' => !is_falsey(bval($body,'available',true)),
        'exchangeEligible' => (bval($body,'exchangeEligible')===true || bval($body,'exchangeEligible')==='true'),
    ];
    $price = is_numeric($product['priceKurus']) ? (int)$product['priceKurus'] : -1;
    $stock = is_numeric($product['stockCount']) ? (int)$product['stockCount'] : -1;
    $category = validate_product_category($product['category'], $product['service']);
    if (!$category) send_error(400, 'Geçerli ve aktif bir kategori seçin.');
    if (!in_array($product['service'],['market','water'],true)) $product['service'] = $category['service'] ?: 'market';
    if (!$product['id'] || !$product['name'] || !$product['brand'] || !$product['unitText'] || $price <= 0 || $stock < 0) send_error(400, 'Ürün alanları geçersiz.');
    $oldPrice = parse_old_price(bval($body, 'oldPriceKurus'), $price);
    ensure_product_discount_schema();
    $storedImage = null;
    try {
        $storedImage = store_product_image($_FILES['image'] ?? null, $product['id']);
        $imageUrl = (is_array($storedImage) ? $storedImage['url'] : null) ?: $product['imageUrl'];
        $imageThumbUrl = is_array($storedImage) ? $storedImage['thumbUrl'] : '';
        q("INSERT INTO products (id, service, service_type, slug, name, brand, unit_text, price_kurus, available, stock_count, stock_on_hand, exchange_eligible, category_slug, category_id, size, description, image_url, image_thumb_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))",
            [$product['id'], $product['service'], $product['service'], $product['id'], $product['name'], $product['brand'], $product['unitText'], $price, $product['available']?1:0, $stock, $stock, $product['exchangeEligible']?1:0, $category['slug'], $category['id'], $product['size'], $product['description'], $imageUrl, $imageThumbUrl]);
        q('UPDATE products SET old_price_kurus = ? WHERE id = ?', [$oldPrice, $product['id']]);
        json_out(201, ['product' => public_product(one('SELECT * FROM products WHERE id = ?', [$product['id']]))]);
    } catch (Exception $e) {
        if (is_array($storedImage)) { @unlink($storedImage['filePath']); @unlink($storedImage['thumbPath']); }
        $m = $e->getMessage();
        if ($e instanceof PDOException && stripos($m,'UNIQUE')!==false) send_error(409, 'Bu ürün kimliği zaten kullanılıyor.');
        if ($m==='IMAGE_TYPE') send_error(400, 'Görsel uzantısı ve MIME türü eşleşmiyor.');
        if ($m==='IMAGE_DIMENSIONS') send_error(400, 'Görsel boyutları 200-5000 piksel arasında olmalıdır.');
        if ($m==='IMAGE_FORMAT') send_error(400, 'Geçerli bir JPEG, PNG veya WEBP görseli yükleyin.');
        send_error(400, 'Ürün veya görsel kaydedilemedi.');
    }
}
if ($M('PATCH', '/api/admin/products/:id')) {
    $s = require_admin();
    $current = one('SELECT * FROM products WHERE id = ?', [clean($params['id'],120)]);
    if (!$current) send_error(404, 'Ürün bulunamadı.');
    $body = body_data();
    $pub = public_product($current);
    $next = [
        'service' => clean(bval($body,'service', $current['service']),20),
        'name' => clean(bval($body,'name', $current['name']),160),
        'brand' => clean(bval($body,'brand', $current['brand']),100),
        'unitText' => clean(bval($body,'unitText', $current['unit_text']),80),
        'category' => clean(bval($body,'category', bval($body,'categoryId', $current['category_slug'])),80),
        'description' => clean(bval($body,'description', $current['description']),500),
        'size' => clean(bval($body,'size', $current['size']),40),
        'priceKurus' => bval($body,'priceKurus', $current['price_kurus']),
        'stockCount' => bval($body,'stockCount', $current['stock_on_hand']),
        'available' => (bval($body,'available')===null) ? (bool)$current['available'] : !is_falsey($body['available']),
        'exchangeEligible' => (bval($body,'exchangeEligible')===null) ? (bool)$current['exchange_eligible'] : (bval($body,'exchangeEligible')===true || bval($body,'exchangeEligible')==='true'),
    ];
    $price = is_numeric($next['priceKurus']) ? (int)$next['priceKurus'] : -1;
    $stock = is_numeric($next['stockCount']) ? (int)$next['stockCount'] : -1;
    $category = validate_product_category($next['category'], $next['service']);
    if (!$category) send_error(400, 'Geçerli ve aktif bir kategori seçin.');
    $next['service'] = $category['service'] ?: (in_array($next['service'],['market','water'],true) ? $next['service'] : 'market');
    if (!$next['name'] || $price <= 0 || $stock < 0 || $stock < (int)$current['stock_reserved']) send_error(400, 'Ürün alanları veya stok değeri geçersiz.');
    ensure_product_discount_schema();
    // Formda eski fiyat alanı gönderildiyse güncelle (boş = indirimi kaldır), gönderilmediyse olduğu gibi bırak
    $oldPrice = array_key_exists('oldPriceKurus', $body)
        ? parse_old_price($body['oldPriceKurus'], $price)
        : (((int)($current['old_price_kurus'] ?? 0)) > $price ? (int)$current['old_price_kurus'] : null);
    $storedImage = null;
    try {
        $storedImage = store_product_image($_FILES['image'] ?? null, $current['id']);
        $imageUrl = (is_array($storedImage) ? $storedImage['url'] : null) ?: clean(bval($body,'imageUrl', $current['image_url']),500);
        $imageThumbUrl = is_array($storedImage) ? $storedImage['thumbUrl'] : ($current['image_thumb_url'] ?: '');
        $pdo = db(); $pdo->beginTransaction();
        q("UPDATE products SET service = ?, service_type = ?, name = ?, brand = ?, unit_text = ?, price_kurus = ?, available = ?, stock_count = ?, stock_on_hand = ?, exchange_eligible = ?, category_slug = ?, category_id = ?, size = ?, description = ?, image_url = ?, image_thumb_url = ?, updated_at = datetime('now') WHERE id = ?",
            [$next['service'], $next['service'], $next['name'], $next['brand'], $next['unitText'], $price, $next['available']?1:0, $stock, $stock, $next['exchangeEligible']?1:0, $category['slug'], $category['id'], $next['size'], $next['description'], $imageUrl, $imageThumbUrl, $current['id']]);
        q('UPDATE products SET old_price_kurus = ? WHERE id = ?', [$oldPrice, $current['id']]);
        if ($stock !== (int)$current['stock_count']) add_inventory_movement($current['id'], 'manual_adjustment', $stock - (int)$current['stock_count'], (int)$current['stock_count'], $stock, 'product', $current['id'], 'Admin stok düzeltmesi.', $s['email'] ?: 'admin');
        $pdo->commit();
        if (is_array($storedImage) && $current['image_url'] && $storedImage['url'] !== $current['image_url']) delete_media_if_unused($current['image_url']);
        json_out(200, ['product' => public_product(one('SELECT * FROM products WHERE id = ?', [$current['id']]))]);
    } catch (Exception $e) {
        if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
        if (is_array($storedImage)) { @unlink($storedImage['filePath']); @unlink($storedImage['thumbPath']); }
        $m = $e->getMessage();
        if ($m==='IMAGE_TYPE') send_error(400, 'Görsel uzantısı ve MIME türü eşleşmiyor.');
        if ($m==='IMAGE_DIMENSIONS') send_error(400, 'Görsel boyutları 200-5000 piksel arasında olmalıdır.');
        if ($m==='IMAGE_FORMAT') send_error(400, 'Geçerli bir JPEG, PNG veya WEBP görseli yükleyin.');
        send_error(400, 'Ürün veya görsel güncellenemedi.');
    }
}
if ($M('DELETE', '/api/admin/products/:id')) {
    require_admin();
    $st = q('UPDATE products SET available = 0 WHERE id = ?', [clean($params['id'],120)]);
    if ($st->rowCount() === 0) send_error(404, 'Ürün bulunamadı.');
    json_out(200, ['ok' => true, 'archived' => true]);
}

// ---------- ADMIN CATEGORIES ----------
if ($M('GET', '/api/admin/categories/:id')) {
    require_admin();
    $row = one('SELECT c.*, COUNT(CASE WHEN p.available = 1 THEN 1 END) AS product_count FROM categories c LEFT JOIN products p ON (p.category_id = c.id OR p.category_slug = c.slug) WHERE c.id = ? GROUP BY c.id', [(int)$params['id']]);
    if (!$row) send_error(404, 'Kategori bulunamadı.');
    json_out(200, ['category' => category_view($row)]);
}
if ($M('GET', '/api/admin/categories')) {
    require_admin();
    $rows = all('SELECT c.*, COUNT(CASE WHEN p.available = 1 THEN 1 END) AS product_count FROM categories c LEFT JOIN products p ON (p.category_id = c.id OR p.category_slug = c.slug) GROUP BY c.id ORDER BY c.sort_order, c.name');
    json_out(200, ['categories' => array_map('category_view', $rows)]);
}
if ($M('POST', '/api/admin/categories')) {
    require_admin(); $body = body_data();
    $service = clean(bval($body,'service','market'),20) ?: 'market'; $name = clean(bval($body,'name'),120); $slug = clean(bval($body,'slug'),120);
    $description = clean(bval($body,'description'),500); $imageUrl = clean(bval($body,'imageUrl'),500); $sortOrder = (int)bval($body,'sortOrder',0);
    if (!in_array($service,['market','water'],true) || !$name || !$slug || $sortOrder < 0) send_error(400, 'Kategori alanları geçersiz.');
    if (one('SELECT id FROM categories WHERE lower(name) = lower(?)', [$name])) send_error(409, 'Bu isimde bir kategori zaten var.');
    try {
        q("INSERT INTO categories (service, name, slug, description, image_url, sort_order, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))", [$service,$name,$slug,$description,$imageUrl,$sortOrder]);
        $id = (int)lastId();
        q('INSERT INTO audit_logs (role, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', ['admin','category_create','category',(string)$id]);
        json_out(201, ['category' => category_view(one('SELECT * FROM categories WHERE id = ?', [$id]))]);
    } catch (PDOException $e) {
        if (stripos($e->getMessage(),'UNIQUE')!==false) send_error(409, 'Bu kategori slug değeri zaten kullanılıyor.');
        throw $e;
    }
}
if ($M('PATCH', '/api/admin/categories/:id')) {
    require_admin(); $id = (int)$params['id'];
    $current = one('SELECT * FROM categories WHERE id = ?', [$id]);
    if (!$current) send_error(404, 'Kategori bulunamadı.');
    $body = body_data();
    $service = clean(bval($body,'service', $current['service'] ?: 'market'),20) ?: 'market';
    $name = clean(bval($body,'name', $current['name']),120);
    $slug = clean(bval($body,'slug', $current['slug']),120);
    $description = clean(bval($body,'description', $current['description']),500);
    $imageUrl = clean(bval($body,'imageUrl', $current['image_url']),500);
    $sortOrder = (int)bval($body,'sortOrder', $current['sort_order']);
    $active = (bval($body,'active')===null) ? (int)$current['active'] : (is_falsey($body['active']) ? 0 : 1);
    if (!in_array($service,['market','water'],true) || !$name || !$slug || $sortOrder < 0) send_error(400, 'Kategori alanları geçersiz.');
    if (one('SELECT id FROM categories WHERE lower(name) = lower(?) AND id != ?', [$name,$id])) send_error(409, 'Bu isimde bir kategori zaten var.');
    try {
        $pdo = db(); $pdo->beginTransaction();
        q("UPDATE categories SET service = ?, name = ?, slug = ?, description = ?, image_url = ?, sort_order = ?, active = ?, updated_at = datetime('now') WHERE id = ?", [$service,$name,$slug,$description,$imageUrl,$sortOrder,$active,$id]);
        if ($slug !== $current['slug']) {
            q('UPDATE products SET category_slug = ? WHERE category_id = ? OR category_slug = ?', [$slug, $id, $current['slug']]);
        }
        $pdo->commit();
        json_out(200, ['category' => category_view(one('SELECT * FROM categories WHERE id = ?', [$id]))]);
    } catch (PDOException $e) {
        if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
        if (stripos($e->getMessage(),'UNIQUE')!==false) send_error(409, 'Bu kategori slug değeri zaten kullanılıyor.');
        throw $e;
    }
}
if ($M('DELETE', '/api/admin/categories/:id')) {
    require_admin();
    $category = one('SELECT id, slug FROM categories WHERE id = ?', [(int)$params['id']]);
    if (!$category) send_error(404, 'Kategori bulunamadı.');
    if (one('SELECT id FROM products WHERE available = 1 AND (category_id = ? OR category_slug = ?) LIMIT 1', [$category['id'], $category['slug']])) send_error(409, 'Bu kategoride ürünler bulunduğu için kategori silinemiyor.');
    q("UPDATE categories SET active = 0, updated_at = datetime('now') WHERE id = ?", [$category['id']]);
    json_out(200, ['ok' => true, 'archived' => true]);
}

// ---------- ADMIN INVENTORY / AUDIT ----------
if ($M('GET', '/api/admin/inventory')) { require_admin(); json_out(200, ['movements' => all('SELECT * FROM inventory_movements ORDER BY id DESC LIMIT 200')]); }
if ($M('GET', '/api/admin/audit-log')) { require_admin(); json_out(200, ['audit' => all('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200')]); }

// ---------- ADMIN USERS ----------
if ($M('GET', '/api/admin/users/:id')) {
    require_admin();
    $user = one('SELECT id, name, email, phone, active, role, created_at AS createdAt FROM users WHERE id = ?', [(int)$params['id']]);
    if (!$user) send_error(404, 'Kullanıcı bulunamadı.');
    $user['active'] = (bool)$user['active']; $user['id'] = (int)$user['id'];
    $addresses = all('SELECT id, title, city, district, neighborhood, full_address AS fullAddress, building, apartment, phone, floor, courier_note AS courierNote, is_default AS isDefault FROM addresses WHERE user_id = ? ORDER BY id DESC', [$user['id']]);
    foreach ($addresses as &$a){$a['id']=(int)$a['id'];$a['isDefault']=(bool)$a['isDefault'];} unset($a);
    $orders = array_map('order_view', all(ORDER_JOIN . ' WHERE o.user_id = ? ORDER BY o.created_at DESC', [$user['id']]));
    $user['addresses'] = $addresses; $user['orders'] = $orders;
    json_out(200, ['user' => $user]);
}
if ($M('GET', '/api/admin/users')) {
    require_admin();
    $query = clean(bval($Q,'query'),120);
    if ($query) { $l="%$query%"; $rows = all('SELECT id, name, email, phone, active, role, created_at AS createdAt FROM users WHERE name LIKE ? OR email LIKE ? OR phone LIKE ? ORDER BY id DESC', [$l,$l,$l]); }
    else $rows = all('SELECT id, name, email, phone, active, role, created_at AS createdAt FROM users ORDER BY id DESC LIMIT 100');
    foreach ($rows as &$u){$u['active']=(bool)$u['active'];$u['id']=(int)$u['id'];} unset($u);
    json_out(200, ['users' => $rows]);
}
if ($M('PATCH', '/api/admin/users/:id')) {
    require_admin(); $userId = (int)$params['id'];
    $active = bval(body_data(),'active') !== false;
    $st = q('UPDATE users SET active = ? WHERE id = ?', [$active?1:0, $userId]);
    if ($st->rowCount() === 0) send_error(404, 'Kullanıcı bulunamadı.');
    q('INSERT INTO audit_logs (role, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', ['admin',$active?'user_activate':'user_deactivate','user',(string)$userId]);
    json_out(200, ['ok' => true, 'active' => $active]);
}
if ($M('DELETE', '/api/admin/users/:id')) {
    require_admin(); $userId = (int)$params['id'];
    if (!one('SELECT id FROM users WHERE id = ?', [$userId])) send_error(404, 'Kullanıcı bulunamadı.');
    $pdo = db(); $pdo->beginTransaction();
    foreach (all('SELECT id FROM orders WHERE user_id = ?', [$userId]) as $o) {
        q('DELETE FROM order_status_history WHERE order_id = ?', [$o['id']]);
        q('DELETE FROM order_items WHERE order_id = ?', [$o['id']]);
        q('DELETE FROM orders WHERE id = ?', [$o['id']]);
    }
    foreach (all('SELECT id FROM carts WHERE user_id = ?', [$userId]) as $c) q('DELETE FROM cart_items WHERE cart_id = ?', [$c['id']]);
    q('DELETE FROM carts WHERE user_id = ?', [$userId]);
    q('DELETE FROM addresses WHERE user_id = ?', [$userId]);
    q('DELETE FROM sessions WHERE user_id = ?', [$userId]);
    q('DELETE FROM users WHERE id = ?', [$userId]);
    q('INSERT INTO audit_logs (role, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', ['admin','user_delete','user',(string)$userId]);
    $pdo->commit();
    json_out(200, ['ok' => true, 'deleted' => true]);
}

// ---------- ADMIN ZONES ----------
if ($M('GET', '/api/admin/zones')) {
    require_admin();
    $rows = all('SELECT id, city, district, neighborhood, active, delivery_fee_kurus AS deliveryFeeKurus, minimum_cart_kurus AS minimumCartKurus, immediate_delivery AS immediateDelivery FROM service_zones ORDER BY city, district, neighborhood');
    foreach ($rows as &$z){$z['id']=(int)$z['id'];$z['active']=(bool)$z['active'];$z['immediateDelivery']=(bool)$z['immediateDelivery'];$z['deliveryFeeKurus']=(int)$z['deliveryFeeKurus'];$z['minimumCartKurus']=(int)$z['minimumCartKurus'];} unset($z);
    json_out(200, ['zones' => $rows]);
}
if ($M('POST', '/api/admin/zones')) {
    require_admin(); $body = body_data();
    $z = ['city'=>clean(bval($body,'city'),80),'district'=>clean(bval($body,'district'),80),'neighborhood'=>clean(bval($body,'neighborhood'),100),
          'deliveryFeeKurus'=>(int)bval($body,'deliveryFeeKurus',0),'minimumCartKurus'=>(int)bval($body,'minimumCartKurus',0),
          'active'=>bval($body,'active')!==false,'immediateDelivery'=>bval($body,'immediateDelivery')!==false];
    if (!$z['city']||!$z['district']||!$z['neighborhood']||$z['deliveryFeeKurus']<0||$z['minimumCartKurus']<0) send_error(400, 'Hizmet bölgesi alanları geçersiz.');
    q('INSERT INTO service_zones (city, district, neighborhood, active, delivery_fee_kurus, minimum_cart_kurus, immediate_delivery) VALUES (?, ?, ?, ?, ?, ?, ?)', [$z['city'],$z['district'],$z['neighborhood'],$z['active']?1:0,$z['deliveryFeeKurus'],$z['minimumCartKurus'],$z['immediateDelivery']?1:0]);
    json_out(201, ['zone' => array_merge(['id'=>(int)lastId()], $z)]);
}
if ($M('PATCH', '/api/admin/zones/:id')) {
    require_admin(); $body = body_data();
    $z = ['city'=>clean(bval($body,'city'),80),'district'=>clean(bval($body,'district'),80),'neighborhood'=>clean(bval($body,'neighborhood'),100),
          'deliveryFeeKurus'=>(int)bval($body,'deliveryFeeKurus',0),'minimumCartKurus'=>(int)bval($body,'minimumCartKurus',0),
          'active'=>bval($body,'active')!==false,'immediateDelivery'=>bval($body,'immediateDelivery')!==false];
    $st = q('UPDATE service_zones SET city = ?, district = ?, neighborhood = ?, active = ?, delivery_fee_kurus = ?, minimum_cart_kurus = ?, immediate_delivery = ? WHERE id = ?', [$z['city'],$z['district'],$z['neighborhood'],$z['active']?1:0,$z['deliveryFeeKurus'],$z['minimumCartKurus'],$z['immediateDelivery']?1:0,(int)$params['id']]);
    if ($st->rowCount() === 0) send_error(404, 'Hizmet bölgesi bulunamadı.');
    json_out(200, ['ok' => true, 'zone' => $z]);
}
if ($M('DELETE', '/api/admin/zones/:id')) {
    require_admin();
    $st = q('UPDATE service_zones SET active = 0 WHERE id = ?', [(int)$params['id']]);
    if ($st->rowCount() === 0) send_error(404, 'Hizmet bölgesi bulunamadı.');
    json_out(200, ['ok' => true]);
}

// ---------- ADMIN SLOTS ----------
if ($M('GET', '/api/admin/slots')) {
    require_admin();
    $rows = all('SELECT id, label, starts_at AS startsAt, ends_at AS endsAt, active FROM delivery_slots ORDER BY starts_at');
    foreach ($rows as &$s){$s['id']=(int)$s['id'];$s['active']=(bool)$s['active'];} unset($s);
    json_out(200, ['slots' => $rows]);
}
if ($M('POST', '/api/admin/slots')) {
    require_admin(); $body = body_data();
    $label = clean(bval($body,'label'),100); $startsAt = clean(bval($body,'startsAt'),40); $endsAt = clean(bval($body,'endsAt'),40);
    if (!$label||!$startsAt||!$endsAt) send_error(400, 'Teslimat slotu alanları zorunludur.');
    q('INSERT INTO delivery_slots (label, starts_at, ends_at, active) VALUES (?, ?, ?, 1)', [$label,$startsAt,$endsAt]);
    json_out(201, ['slot' => ['id'=>(int)lastId(),'label'=>$label,'startsAt'=>$startsAt,'endsAt'=>$endsAt,'active'=>true]]);
}
if ($M('PATCH', '/api/admin/slots/:id')) {
    require_admin(); $body = body_data();
    $st = q('UPDATE delivery_slots SET label = ?, starts_at = ?, ends_at = ?, active = ? WHERE id = ?', [clean(bval($body,'label'),100),clean(bval($body,'startsAt'),40),clean(bval($body,'endsAt'),40), bval($body,'active')===false?0:1, (int)$params['id']]);
    if ($st->rowCount() === 0) send_error(404, 'Teslimat slotu bulunamadı.');
    json_out(200, ['ok' => true]);
}
if ($M('DELETE', '/api/admin/slots/:id')) {
    require_admin();
    $st = q('UPDATE delivery_slots SET active = 0 WHERE id = ?', [(int)$params['id']]);
    if ($st->rowCount() === 0) send_error(404, 'Teslimat slotu bulunamadı.');
    json_out(200, ['ok' => true]);
}

// ---------- ADMIN SETTINGS ----------
if ($M('GET', '/api/admin/settings')) {
    require_admin();
    $rows = all('SELECT key, value FROM settings ORDER BY key'); $out=[]; foreach ($rows as $r) $out[$r['key']]=$r['value'];
    json_out(200, ['settings' => (object)$out]);
}
if ($M('PATCH', '/api/admin/settings')) {
    require_admin(); $body = body_data();
    $pdo = db(); $pdo->beginTransaction();
    $i = 0;
    foreach ($body as $key => $value) {
        if ($i++ >= 30) break;
        $ck = clean($key, 80);
        if ($ck) q('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [$ck, clean($value, 500)]);
    }
    $pdo->commit();
    $rows = all('SELECT key, value FROM settings ORDER BY key'); $out=[]; foreach ($rows as $r) $out[$r['key']]=$r['value'];
    json_out(200, ['settings' => (object)$out]);
}

// Eşleşme yok
send_error(404, 'Bulunamadı.');

} catch (Throwable $e) {
    @error_log('API error: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    send_error(500, 'İşlem sırasında sunucu hatası oluştu.');
}

// ---- Admin sipariş onay/ret (yardımcı) ----
function validate_product_category($category, string $service = '') {
    if (!$category) return null;
    if ($service !== '') {
        $exact = one('SELECT id, slug, service FROM categories WHERE (id = ? OR slug = ?) AND service = ? AND active = 1', [is_numeric($category) ? (int)$category : -1, clean($category,80), $service]);
        if ($exact) return $exact;
    }
    return one('SELECT id, slug, service FROM categories WHERE (id = ? OR slug = ?) AND active = 1', [is_numeric($category) ? (int)$category : -1, clean($category,80)]);
}
function change_order_approval(string $orderId, string $adminStatus, array $session, string $rejectionReason = '') {
    $pdo = db(); $pdo->beginTransaction();
    try {
        $order = one('SELECT * FROM orders WHERE id = ?', [$orderId]);
        if (!$order || $order['status'] !== 'pending_admin_review') { $pdo->rollBack(); return ['changed' => false]; }
        $items = all('SELECT product_id, quantity FROM order_items WHERE order_id = ?', [$orderId]);
        $adminBy = $session['email'] ?: 'admin';
        if ($adminStatus === 'confirmed') {
            foreach ($items as $item) {
                $pr = one('SELECT stock_count, stock_on_hand, stock_reserved FROM products WHERE id = ?', [$item['product_id']]);
                if (!$pr || (int)$pr['stock_reserved'] < (int)$item['quantity']) throw new Exception('STOCK_RESERVATION');
                q('UPDATE products SET stock_reserved = stock_reserved - ?, stock_count = stock_count - ?, stock_on_hand = stock_on_hand - ? WHERE id = ?', [$item['quantity'],$item['quantity'],$item['quantity'],$item['product_id']]);
                add_inventory_movement($item['product_id'], 'sale', (int)$item['quantity'], (int)$pr['stock_on_hand'], (int)$pr['stock_on_hand'] - (int)$item['quantity'], 'order', $orderId, 'Admin siparişi onayladı.', $adminBy);
            }
            q("UPDATE orders SET status = ?, approved_by = ?, approved_at = datetime('now') WHERE id = ?", ['confirmed', $adminBy, $orderId]);
        } else {
            foreach ($items as $item) {
                $pr = one('SELECT stock_count, stock_reserved FROM products WHERE id = ?', [$item['product_id']]);
                q('UPDATE products SET stock_reserved = MAX(0, stock_reserved - ?) WHERE id = ?', [$item['quantity'], $item['product_id']]);
                add_inventory_movement($item['product_id'], 'reservation_release', (int)$item['quantity'], (int)$pr['stock_count'], (int)$pr['stock_count'], 'order', $orderId, $rejectionReason ?: 'Admin siparişi reddetti.', (string)($session['user_id'] ?? ''));
            }
            q("UPDATE orders SET status = ?, rejected_by = ?, rejected_at = datetime('now'), rejection_reason = ? WHERE id = ?", ['rejected', $adminBy, $rejectionReason, $orderId]);
        }
        touch_order_status($orderId, 'pending_admin_review', $adminStatus, $adminBy, $rejectionReason ?: ('Admin ' . ($adminStatus === 'confirmed' ? 'onayladı' : 'reddetti') . '.'));
        q('INSERT INTO audit_logs (role, action, entity_type, entity_id) VALUES (?, ?, ?, ?)', ['admin', "order_{$adminStatus}", 'order', $orderId]);
        $pdo->commit();
        return ['changed' => true, 'previousStatus' => 'pending_admin_review', 'status' => $adminStatus];
    } catch (Exception $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if ($e->getMessage() === 'STOCK_RESERVATION') send_error(409, 'Rezerv stok artık yeterli değil.');
        throw $e;
    }
}
