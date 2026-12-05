# API Documentation — Multi-Site GoPay & GoFood QRIS Gateway

**Base URL:** `https://payments.jamestimothy.com` *(sesuaikan dengan domain Anda)*  
**Admin Panel:** `https://payments.jamestimothy.com/admin`

---

## 1. Autentikasi (Multi-Site API Key)

Semua endpoint Partner API wajib menyertakan **API Key** milik site yang dibuat di Admin Panel (`/admin` → **Multi-Site / API Key**).

Kirim API Key melalui salah satu cara berikut:
- **Header (Disarankan):** `x-api-key: sk_live_xxxxxxxxxxxx`
- **Query String:** `?api_key=sk_live_xxxxxxxxxxxx`

---

## 2. Daftar Endpoint

### A. Health Check (Publik)
`GET /health`

Mengecek status server, koneksi MySQL, dan status konfigurasi email.

**Response `200 OK`:**
```json
{
  "status": "OK",
  "service": "GoPay & GoFood Multi-Site Gateway",
  "db_connected": true,
  "db_error": null,
  "email_enabled": true,
  "timestamp": "2026-12-05T15:30:00.000Z"
}
```

---

### B. Buat Pembayaran QRIS Dinamis
`POST /create-qris` *(juga mendukung `GET /create-qris` untuk parameter sederhana)*

Membuat QRIS dinamis berlaku 5 menit, menyimpan data pembeli & daftar barang yang dibeli, dan mengembalikan link halaman pembayaran (`qris_url`). Saat lunas, sistem otomatis:
1. Mengirim **email bukti pembayaran ke pembeli** (`customer_email`).
2. Mengirim **email notifikasi ke admin/merchant**.
3. Mengirim **Webhook `POST`** ke website pemohon.
4. Mengalihkan (redirect) browser pembeli ke `redirect_url`.

#### Request Body (JSON)
| Field | Tipe | Wajib | Keterangan |
| :--- | :--- | :---: | :--- |
| `amount` | integer | **Ya** | Nominal dalam Rupiah (contoh: `25000`). |
| `external_id` | string | Tidak | ID Invoice / Order dari website Anda (contoh: `"INV-2026-001"`). |
| `customer_name` | string | Tidak | Nama pembeli (bisa juga nested `customer.name`). |
| `customer_email` | string | Tidak | Email pembeli — jika diisi, struk lunas otomatis dikirim ke email ini. |
| `customer_phone` | string | Tidak | No HP / WhatsApp pembeli. |
| `items` | array / string | Tidak | Daftar barang yang dibeli: `[{"name": "Produk A", "qty": 2, "price": 12500}]` atau pakai `item_name: "Produk A"`. |
| `notes` | string | Tidak | Catatan tambahan pesanan. |
| `webhook_url` | string (URL) | Tidak | Override Webhook URL khusus transaksi ini (jika kosong, pakai default milik site). |
| `redirect_url` | string (URL) | Tidak | URL tujuan redirect setelah pembayaran berhasil (jika kosong, pakai `default_redirect_url` milik site). |

#### Contoh Request (cURL)
```bash
curl -X POST https://payments.jamestimothy.com/create-qris \
  -H "Content-Type: application/json" \
  -H "x-api-key: sk_live_xxxxxxxxxxxx" \
  -d '{
    "amount": 25000,
    "external_id": "INV-2026-001",
    "customer_name": "Budi Santoso",
    "customer_email": "budi@gmail.com",
    "customer_phone": "081234567890",
    "items": [
      { "name": "Paket Premium 1 Bulan", "qty": 1, "price": 25000 }
    ],
    "notes": "Akun budi@gmail.com",
    "webhook_url": "https://websitekamu.com/api/webhook/qris",
    "redirect_url": "https://websitekamu.com/terima-kasih"
  }'
```

#### Contoh Request (JavaScript / Node.js)
```javascript
const res = await fetch('https://payments.jamestimothy.com/create-qris', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': 'sk_live_xxxxxxxxxxxx'
  },
  body: JSON.stringify({
    amount: 25000,
    external_id: 'INV-2026-001',
    customer_name: 'Budi Santoso',
    customer_email: 'budi@gmail.com',
    items: [{ name: 'Paket Premium 1 Bulan', qty: 1, price: 25000 }],
    redirect_url: 'https://websitekamu.com/terima-kasih'
  })
});
const { data } = await res.json();
// Arahkan pembeli ke data.qris_url
console.log(data.qris_url);
```

#### Contoh Request (PHP)
```php
<?php
$ch = curl_init('https://payments.jamestimothy.com/create-qris');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'x-api-key: sk_live_xxxxxxxxxxxx'
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'amount' => 25000,
        'external_id' => 'INV-2026-001',
        'customer_name' => 'Budi Santoso',
        'customer_email' => 'budi@gmail.com',
        'items' => [
            ['name' => 'Paket Premium 1 Bulan', 'qty' => 1, 'price' => 25000]
        ],
        'redirect_url' => 'https://websitekamu.com/terima-kasih'
    ])
]);
$response = json_decode(curl_exec($ch), true);
header('Location: ' . $response['data']['qris_url']);
```

#### Response `200 OK`
```json
{
  "success": true,
  "data": {
    "qris_id": "a1b2c3d4e5",
    "trx_id": "TRX-8F9A1B2C",
    "external_id": "INV-2026-001",
    "site": "Toko James",
    "qris_url": "https://payments.jamestimothy.com/qr/a1b2c3d4e5",
    "qris_code": "000201010212...",
    "amount": 25000,
    "customer": {
      "name": "Budi Santoso",
      "email": "budi@gmail.com",
      "phone": "081234567890"
    },
    "items": [
      { "name": "Paket Premium 1 Bulan", "qty": 1, "price": 25000 }
    ],
    "redirect_url": "https://websitekamu.com/terima-kasih",
    "expires_at": "2026-12-05T15:35:00.000Z",
    "expires_in": "5 menit"
  }
}
```

---

### C. Halaman Pembayaran Pembeli & Auto-Redirect
- **Halaman Checkout Interaktif:** `GET /qr/:qris_id`
- **Gambar QR Mentah (PNG):** `GET /qr/:qris_id?raw=1`

Saat pembayaran terverifikasi **PAID**, jika `redirect_url` disetel (per-request atau default milik site), pembeli otomatis dialihkan dalam 3 detik ke:
```text
https://websitekamu.com/terima-kasih?trx_id=TRX-8F9A1B2C&external_id=INV-2026-001&status=PAID
```

---

### D. Cek Status QRIS (Publik — Tanpa API Key)
`GET /api/qr-status/:qris_id`

Digunakan oleh frontend untuk polling status pembayaran.

**Response saat Lunas (`200 OK`):**
```json
{
  "success": true,
  "paid": true,
  "status": "PAID",
  "transaction": {
    "transaction_id": "ws_tx_123456",
    "order_id": "GO-123456",
    "amount": 25000,
    "payer_issuer": "GoPay",
    "payment_type": "QRIS",
    "transaction_time": "2026-12-05T15:31:20.000Z"
  }
}
```
Nilai `status`: `PENDING`, `PAID`, `EXPIRED`, `NOT_FOUND`.

---

### E. Cek Pembayaran Masuk (Server-to-Server)
`POST /check-payment` *(membutuhkan `x-api-key`)*

```json
{
  "trx_id": "TRX-8F9A1B2C"
}
```
*(Atau bisa kirim `qris_id`, atau kombinasi `amount` + `startTime`.)*

---

### F. Riwayat Mutasi Transaksi
- `GET /transactions?pageSize=20` *(membutuhkan `x-api-key`)*
- `GET /transactions/all` *(mutasi bulan ini, membutuhkan `x-api-key`)*

---

### G. Cek & Update Token GoFood via API
- `GET /token-status` *(membutuhkan `x-api-key`)*
- `POST /api/import-tokens` *(membutuhkan `x-api-key`)*:
  ```json
  {
    "access_token": "eyJhbGciOi...",
    "refresh_token": "opsional_atau_kosong"
  }
  ```

---

## 3. Spesifikasi Webhook (`payment.paid`)

Saat pembayaran berhasil diverifikasi, gateway mengirim HTTP `POST` JSON ke `webhook_url`. Jika server Anda gagal merespons `2xx`, gateway otomatis melakukan **retry hingga 3 kali** (jeda 5 detik & 15 detik), dan bisa dikirim ulang manual dari Admin Panel.

### Headers Webhook
- `Content-Type: application/json`
- `X-Gateway-Event: payment.paid`
- `X-Gateway-Trx-Id: TRX-8F9A1B2C`
- `X-Webhook-Signature: <hmac-sha256-hex>` *(menggunakan `webhook_secret` milik site)*

### Body Payload Webhook
```json
{
  "event": "payment.paid",
  "qris_id": "a1b2c3d4e5",
  "trx_id": "TRX-8F9A1B2C",
  "external_id": "INV-2026-001",
  "site_id": 1,
  "site_name": "Toko James",
  "amount": 25000,
  "status": "PAID",
  "paid_at": "2026-12-05T15:31:20.000Z",
  "customer": {
    "name": "Budi Santoso",
    "email": "budi@gmail.com",
    "phone": "081234567890"
  },
  "items": [
    { "name": "Paket Premium 1 Bulan", "qty": 1, "price": 25000 }
  ],
  "notes": "Akun budi@gmail.com",
  "redirect_url": "https://websitekamu.com/terima-kasih",
  "transaction": {
    "transaction_id": "ws_tx_123456",
    "order_id": "GO-123456",
    "payer_issuer": "GoPay",
    "payment_type": "QRIS"
  }
}
```

### Contoh Verifikasi Signature Webhook

#### Node.js (Express)
```javascript
const crypto = require('crypto');

app.post('/api/webhook/qris', express.raw({ type: 'application/json' }), (req, res) => {
  const signature = req.headers['x-webhook-signature'];
  const expected = crypto
    .createHmac('sha256', process.env.GATEWAY_WEBHOOK_SECRET)
    .update(req.body)
    .digest('hex');

  if (signature !== expected) {
    return res.status(401).send('Invalid signature');
  }

  const event = JSON.parse(req.body.toString());
  if (event.event === 'payment.paid') {
    // Tandai order event.external_id sebagai LUNAS di database Anda
    console.log('Order lunas:', event.external_id, event.amount);
  }
  res.status(200).json({ received: true });
});
```

#### PHP
```php
<?php
$rawBody = file_get_contents('php://input');
$signature = $_SERVER['HTTP_X_WEBHOOK_SIGNATURE'] ?? '';
$expected = hash_hmac('sha256', $rawBody, 'whsec_secret_dari_admin_panel');

if (!hash_equals($expected, $signature)) {
    http_response_code(401);
    exit('Invalid signature');
}

$data = json_decode($rawBody, true);
if (($data['event'] ?? '') === 'payment.paid') {
    $externalId = $data['external_id'];
    $amount = $data['amount'];
    // Update status pesanan menjadi LUNAS di database website Anda
}
http_response_code(200);
echo json_encode(['received' => true]);
```

---

## 4. Kode Error Umum

| HTTP Status | Keterangan |
| :---: | :--- |
| `400` | Parameter tidak valid (misalnya `amount` kosong/bukan angka). |
| `401` | API Key tidak valid / site sedang dinonaktifkan / sesi admin habis. |
| `404` | QRIS atau resource tidak ditemukan. |
| `410` | QRIS sudah kedaluwarsa (`raw=1`). |
| `500` | Kesalahan internal atau API GoFood menolak token (`401`/`403` — admin akan otomatis menerima email peringatan). |
| `503` | Database MySQL belum terhubung. |
