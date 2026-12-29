# Marjinal Market

Online market ve damacana su siparişi sitesi. Canlı: https://marjinalmarket.com

- **Teknoloji:** PHP, SQLite, JavaScript (derleme adımı yok)
- **Özellikler:** SMS doğrulamalı üyelik, sepet, sipariş ve canlı sipariş takibi, ürün/stok/sipariş yönetim paneli

## Yerelde çalıştırma
```bash
php kurulum.php
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=demo1234 php -S localhost:8080 local-router.php
```

- Mağaza: http://localhost:8080 (örnek üye: `ayse@example.com` / `demo1234`)
- Yönetim paneli: http://localhost:8080/admin.html

`kurulum.php` tamamen uydurma ürün, üye ve siparişler oluşturur. SMS denemek için `data/sms-config.example.php` dosyasını `data/sms-config.php` olarak kopyalayın.
