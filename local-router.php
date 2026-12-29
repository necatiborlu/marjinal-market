<?php
// SADECE YEREL GELİŞTİRME İÇİN - sunucuya yüklemeyin.
// Kullanım: php -S localhost:8080 local-router.php
// cPanel'deki .htaccess'in yaptığı gibi /api/* isteklerini api.php'ye yönlendirir.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (strpos($path, '/api') === 0) { require __DIR__ . '/api.php'; return true; }
if (strpos($path, '/data/') === 0 || basename($path) === 'local-router.php') { http_response_code(403); return true; }
return false; // statik dosyalar (html, css, js, görseller)
