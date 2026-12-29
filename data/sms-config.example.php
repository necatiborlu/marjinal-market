<?php
/*
 * MARJİNAL MARKET - SMS doğrulama ayarları (Netgsm)
 * ---------------------------------------------------
 * Bu dosya data/ klasöründe durur; o klasör tarayıcıdan açılamaz.
 * Şifreni sadece bu dosyaya yaz. Kimseyle (Claude dahil) paylaşma.
 *
 * mode (çalışma şekli):
 *   'off'  -> SMS doğrulaması KAPALI. Site eskisi gibi kodsuz çalışır.
 *   'test' -> SMS GİTMEZ. Kod ekranda "TEST MODU" kutusunda gösterilir. Deneme içindir.
 *   'live' -> Netgsm üzerinden GERÇEK SMS gider. Aşağıdaki 3 bilgi dolu olmalı.
 */
return [
    'mode'      => 'test',

    // Netgsm panelindeki API kullanıcısının bilgileri (tırnakların İÇİNE yaz)
    'usercode'  => '',   // Netgsm kullanıcı adı (örnek: 850XXXXXXX)
    'password'  => '',   // Netgsm API şifresi
    'msgheader' => '',   // Onaylı SMS başlığın (örnek: MARJINAL) - büyük/küçük harf panelde nasılsa öyle

    // Güvenlik ayarları (istersen değiştirebilirsin)
    'code_ttl'           => 180, // Kod kaç saniye geçerli (180 = 3 dakika)
    'resend_wait'        => 60,  // Tekrar kod istemek için kaç saniye beklensin
    'max_per_phone_hour' => 5,   // Bir numaraya saatte en fazla kaç kod gitsin
    'max_per_ip_hour'    => 10,  // Bir internet bağlantısından saatte en fazla kaç kod istensin
    'max_attempts'       => 5,   // Bir kod için en fazla kaç yanlış deneme
];
