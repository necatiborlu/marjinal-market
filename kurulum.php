<?php
/**
 * Örnek veritabanı kurulumu. Yalnızca komut satırından çalışır:
 *   php kurulum.php
 * data/app.sqlite dosyasını uydurma ürün, üye ve siparişlerle oluşturur.
 */
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }

$file = __DIR__ . '/data/app.sqlite';
if (file_exists($file)) { fwrite(STDERR, "data/app.sqlite zaten var, dokunulmadı.\n"); exit(1); }

$db = new PDO('sqlite:' . $file, null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->exec('PRAGMA foreign_keys = ON');
$db->exec((string)file_get_contents(__DIR__ . '/data/schema.sql'));
$now = gmdate('Y-m-d H:i:s');

function ekle(PDO $db, string $table, array $row): void {
    $cols = array_keys($row);
    $db->prepare("INSERT INTO $table (" . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')')
       ->execute(array_values($row));
}

$db->beginTransaction();

$categories = [
    ['market', 'Meyve & Sebze', 'meyve-sebze'], ['market', 'Temel Gıda', 'temel-gida'],
    ['market', 'İçecek', 'icecek'], ['market', 'Temizlik', 'temizlik'],
    ['water', 'Damacana', 'damacana'], ['water', 'Cam & PET', 'cam-pet'], ['water', 'Aksesuar', 'aksesuar'],
];
$catId = [];
foreach ($categories as $i => [$service, $name, $slug]) {
    ekle($db, 'categories', ['service' => $service, 'name' => $name, 'slug' => $slug, 'sort_order' => $i + 1, 'created_at' => $now, 'updated_at' => $now]);
    $catId[$slug] = (int)$db->lastInsertId();
}
$brandId = [];
foreach ([['water', 'Örnek Su'], ['market', 'Örnek Market']] as [$service, $name]) {
    ekle($db, 'brands', ['service' => $service, 'name' => $name]);
    $brandId[$service] = [(int)$db->lastInsertId(), $name];
}

$products = [
    // id, hizmet, ad, birim, kuruş, kategori, ölçü, stok
    ['su-damacana-19l', 'water', '19 L Damacana Su', '19 L', 9500, 'damacana', '19l', 80],
    ['su-cam-15l', 'water', '15 L Cam Damacana', '15 L', 12800, 'cam-pet', '15l', 40],
    ['su-pet-5l', 'water', '5 L Pet Su', '5 L', 4500, 'cam-pet', '5l', 60],
    ['su-pompa', 'water', 'Şarjlı Su Pompası', '1 adet', 24900, 'aksesuar', 'accessory', 15],
    ['muz-1kg', 'market', 'Muz', '1 kg', 7900, 'meyve-sebze', '1kg', 35],
    ['domates-1kg', 'market', 'Domates', '1 kg', 4400, 'meyve-sebze', '1kg', 50],
    ['sut-1l', 'market', 'Günlük Süt', '1 L', 4900, 'temel-gida', '1l', 45],
    ['makarna-500g', 'market', 'Makarna', '500 g', 2900, 'temel-gida', '500g', 90],
    ['filtre-kahve', 'market', 'Filtre Kahve', '250 g', 16900, 'icecek', '250g', 20],
    ['sivi-sabun', 'market', 'Sıvı Sabun', '500 ml', 6400, 'temizlik', '500ml', 30],
    ['kagit-havlu', 'market', 'Kağıt Havlu', '6 rulo', 11900, 'temizlik', 'pack', 8],
];
foreach ($products as [$id, $service, $name, $unit, $price, $cat, $size, $stock]) {
    ekle($db, 'products', [
        'id' => $id, 'service' => $service, 'service_type' => $service, 'slug' => $id, 'name' => $name,
        'brand' => $brandId[$service][1], 'brand_id' => $brandId[$service][0], 'unit_text' => $unit,
        'price_kurus' => $price, 'stock_count' => $stock, 'stock_on_hand' => $stock,
        'exchange_eligible' => $cat === 'damacana' ? 1 : 0, 'category_slug' => $cat, 'category_id' => $catId[$cat],
        'size' => $size, 'description' => 'Örnek ürün açıklaması.', 'created_at' => $now, 'updated_at' => $now,
    ]);
}

foreach (['Örnek Mahallesi', 'Deneme Mahallesi'] as $n) {
    ekle($db, 'service_zones', ['city' => 'Konya', 'district' => 'Selçuklu', 'neighborhood' => $n, 'delivery_fee_kurus' => 1500, 'minimum_cart_kurus' => 10000]);
}
foreach ([['Öğleden Sonra (14:00 - 16:00)', '14:00', '16:00'], ['Akşam (18:00 - 20:00)', '18:00', '20:00']] as [$l, $s, $e]) {
    ekle($db, 'delivery_slots', ['label' => $l, 'starts_at' => $s, 'ends_at' => $e]);
}
foreach (['store_name' => 'MARJİNAL MARKET', 'announcement' => '', 'default_delivery_fee_kurus' => '1500', 'default_minimum_cart_kurus' => '10000', 'allow_different_brand_exchange' => '1'] as $k => $v) {
    ekle($db, 'settings', ['key' => $k, 'value' => $v]);
}

$uyeler = [['Ayşe', 'Örnek', 'ayse@example.com', '05550000001'], ['Mehmet', 'Deneme', 'mehmet@example.com', '05550000002']];
foreach ($uyeler as $i => [$ad, $soyad, $mail, $tel]) {
    ekle($db, 'users', ['name' => "$ad $soyad", 'first_name' => $ad, 'last_name' => $soyad, 'email' => $mail, 'phone' => $tel, 'password_hash' => password_hash('demo1234', PASSWORD_DEFAULT), 'phone_verified_at' => $now]);
    $uid = (int)$db->lastInsertId();
    ekle($db, 'addresses', ['user_id' => $uid, 'title' => 'Ev', 'city' => 'Konya', 'district' => 'Selçuklu', 'neighborhood' => 'Örnek Mahallesi', 'full_address' => 'Örnek Sokak No: ' . ($i + 1), 'building' => (string)($i + 1), 'apartment' => '3', 'floor' => '1', 'phone' => $tel, 'is_default' => 1]);
    $aid = (int)$db->lastInsertId();
    [$pid, , $pname, $unit, $price] = $products[$i * 6];
    $oid = 'ornek-siparis-' . ($i + 1);
    ekle($db, 'orders', ['id' => $oid, 'public_order_number' => 'DEMO-000' . ($i + 1), 'user_id' => $uid, 'address_id' => $aid, 'status' => 'received', 'payment_method' => 'cash_on_delivery', 'subtotal_kurus' => $price * 2, 'delivery_fee_kurus' => 1500, 'total_kurus' => $price * 2 + 1500, 'address_city_snapshot' => 'Konya', 'address_district_snapshot' => 'Selçuklu', 'address_neighborhood_snapshot' => 'Örnek Mahallesi', 'address_full_snapshot' => 'Örnek Sokak No: ' . ($i + 1), 'address_phone_snapshot' => $tel, 'status_updated_at' => $now]);
    ekle($db, 'order_items', ['order_id' => $oid, 'product_id' => $pid, 'name_snapshot' => $pname, 'product_name_snapshot' => $pname, 'unit_text_snapshot' => $unit, 'unit_price_kurus' => $price, 'unit_price_kurus_snapshot' => $price, 'quantity' => 2, 'line_total_kurus' => $price * 2]);
    ekle($db, 'order_status_history', ['order_id' => $oid, 'status' => 'received', 'new_status' => 'received', 'note' => 'Örnek sipariş']);
}
$db->commit();
echo "Örnek veritabanı hazır: data/app.sqlite\n";
