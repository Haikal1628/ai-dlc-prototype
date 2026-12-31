# Panduan memasang Flutter dan Gradle untuk agent New Order

Agent Software Engineer bisa menulis aplikasi HP dengan React Native, Flutter, atau Kotlin. React Native sudah bisa diperiksa di laptop ini.
Flutter dan Kotlin belum, karena alatnya belum terpasang. Panduan ini untuk memasang alat itu dan membuktikan contohnya jalan.

**Belum ada kode Flutter atau Kotlin yang pernah dijalankan.** Jadi wajar kalau ada yang gagal di percobaan pertama.
Catat hasilnya apa adanya, dan jangan ubah tes supaya lolos.

## Yang sudah ada di laptop ini

Dilihat 31 Desember 2026:

- Java 17
- Android SDK di `%LOCALAPPDATA%\Android\Sdk`, dengan `platforms/android-37.0` dan `build-tools/36.0.0`
- Git Bash dan Bun
- Ruang kosong 127 GB

## Yang harus diunduh

| Alat | Versi | Ukuran | SHA-256 |
| --- | --- | --- | --- |
| [Flutter SDK](https://storage.googleapis.com/flutter_infra_release/releases/stable/windows/flutter_windows_3.50.4-stable.zip) | 3.50.4 stable | 1,87 GB | `e0a7cffff696d6ecb906d4d67b1366a2b35889927f833c47aa994266693bece2` |
| [Android SDK Command-line Tools](https://developer.android.com/studio#command-line-tools-only) | terbaru | belum dicek | tertulis di halamannya |
| [Gradle](https://services.gradle.org/distributions/gradle-9.7.0-bin.zip) | 9.7.0 | 150 MB | `84fbba45c7f4c64abc77460e1c00f541e9f960e3c7ed2538f1ede19eacd873ae` |

Android SDK di laptop ini belum punya Command-line Tools. Tanpa itu, lisensi Android tidak bisa disetujui dan bagian Android yang kurang tidak bisa
dipasang. Aplikasi Flutter perlu dua bagian lagi: Platform 36 dan NDK 28.2.13676358. Kotlin tidak perlu keduanya.

Waktu pertama dijalankan, Flutter dan Gradle mengunduh lagi sendiri. Untuk Kotlin perkiraannya 1 sampai 1,5 GB. Untuk Flutter ukurannya belum diketahui.

Pakai versi yang tertulis, bukan yang terbaru. Versi-versi ini dipilih supaya cocok satu sama lain.

## 1. Pasang

1. Unduh kedua file, lalu cocokkan sidik jarinya di PowerShell:

   ```powershell
   (Get-FileHash .\flutter_windows_3.50.4-stable.zip -Algorithm SHA256).Hash
   (Get-FileHash .\gradle-9.7.0-bin.zip -Algorithm SHA256).Hash
   ```

   Huruf besar atau kecil tidak masalah. Kalau isinya beda, jangan dipakai.
2. Ekstrak ke folder tanpa spasi, misalnya `C:\dev\flutter` dan `C:\dev\gradle-9.7.0`.
3. Tambahkan `C:\dev\flutter\bin` dan `C:\dev\gradle-9.7.0\bin` ke PATH akun Windows.
4. Buka terminal baru, lalu periksa:

   ```bash
   flutter --version
   gradle --version
   flutter doctor -v
   ```

5. Pasang Command-line Tools: ekstrak isinya sampai ada `%LOCALAPPDATA%\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat`. Lalu di PowerShell:

   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat" "platforms;android-36" "ndk;28.2.13676358"
   flutter doctor --android-licenses
   flutter doctor -v
   ```

   Bagian Android di hasil terakhir harus bertanda centang.

## 2. Buktikan contohnya

Tutup dulu Android Studio, Docker, dan server New Order, karena memori laptop terbatas. Mulai dari folder repository ini. Jalankan satu per satu di Git Bash, jangan bersamaan:

```bash
# Folder paket milik New Order. Tanpa dua baris ini, mesinnya nanti bilang paketnya belum pernah diunduh.
export PUB_CACHE="$(cygpath -m "$LOCALAPPDATA")/new-order/app-tools/pub"
export GRADLE_USER_HOME="$(cygpath -m "$LOCALAPPDATA")/new-order/app-tools/gradle"

cd docs/aidlc/contoh-hp/flutter
bash verify.sh 2>&1 | tee hasil-flutter.txt

cd ../kotlin
bash verify.sh 2>&1 | tee hasil-kotlin.txt
```

Contohnya ada di `docs/aidlc/contoh-hp/`. Skripnya bekerja di salinan, jadi contohnya tidak berubah. Di akhir tertulis bagian mana yang gagal.

| | Tanda berhasil |
| --- | --- |
| Flutter | Tertulis `Everything passed.` |
| Kotlin | Tertulis `Everything held.` |
| APK | Ada `app-release.apk` untuk Flutter dan `app-debug.apk` untuk Kotlin |

Waktu skrip Flutter berhenti dan meminta dilihat, buka `http://127.0.0.1:39471/` di Chrome. Harus ada tiga contoh lowongan, terbaca di mode terang dan gelap.

## 3. Kalau ada yang gagal

| Yang muncul | Kemungkinan |
| --- | --- |
| Hanya bagian format yang gagal | Contohnya dirapikan dengan tangan. Bedanya cuma spasi dan baris, jadi ambil versi dari alatnya |
| Hilt tidak bisa membaca metadata Kotlin 2.4 | Tambahkan `ksp("org.jetbrains.kotlin:kotlin-metadata-jvm:2.4.21")` di `dependencies` |
| `work` atau `verify-work` masih ada | Sisa percobaan sebelumnya. Hapus folder itu, lalu ulangi |
| Berhenti karena memori | Tutup program lain, lalu ulangi |

Selain itu, simpan `hasil-flutter.txt` dan `hasil-kotlin.txt`. Kesalahannya perlu diperbaiki di aturan yang dibaca agent, bukan cuma di contohnya.

## 4. Sesudah semuanya lolos

1. Nyalakan ulang mesin New Order dari terminal baru, supaya Flutter dan Gradle terbaca.
2. Mesin bekerja tanpa mengunduh apa pun. Kalau agent memakai paket baru yang belum ada di folder tadi, aplikasinya ditandai belum dicoba.
   Supaya mesin boleh mengunduhnya sendiri, nyalakan dengan `AIDLC_APP_DOWNLOADS=1`. Tanyakan dulu ke pemilik project.
3. Buka pekerjaan yang bertanda belum di-build atau dicoba, lalu minta diperiksa lagi.
4. Catat di PRD bahwa Flutter dan Kotlin sudah terbukti, lengkap dengan tanggal dan versinya.
