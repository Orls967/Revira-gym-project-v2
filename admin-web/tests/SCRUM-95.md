# Regresi Admin Web SCRUM-95

Jalankan dari folder `admin-web` setelah dependensi proyek terpasang. Gunakan Chromium atau Chrome desktop dan Playwright Core. Harness menjalankan Vite lokal, membuka halaman Kelas yang dipakai produksi, dan mengintersep API dengan fixture terkontrol.

Contoh PowerShell menggunakan tooling QA terpisah:

```powershell
$env:QA95_PLAYWRIGHT = 'C:\qa-tools\node_modules\playwright-core'
$env:QA95_BROWSER = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node --test --test-timeout=20000 tests/scrum95-regression.test.mjs
```

Jika `QA95_PLAYWRIGHT` kosong, Node mencari paket `playwright-core` melalui resolusi modul biasa. Jika `QA95_BROWSER` kosong, Playwright mencoba Chromium bawaannya. Harness tidak menambahkan dependensi proyek. Pengujian transport ini mencakup R1 hingga R7. Jalankan TC3-40 dengan Laravel dan database QA terisolasi secara terpisah untuk memverifikasi kontrak HTTP, perubahan booking, dan integrasi member.
