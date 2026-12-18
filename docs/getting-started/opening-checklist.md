---
title: Daftar Periksa Pembukaan
sidebarTitle: Pembukaan
description: Langkah membuka kedai setiap pagi, berurutan dari pintu hingga mesin kasir.
sidebarIcon: list-checks
sidebarOrder: 1
---

Pembukaan kedai dimulai empat puluh lima menit sebelum jam buka. Waktu tersebut cukup untuk memanaskan mesin espreso, menyetel gilingan, dan menyiapkan kas sebelum pelanggan pertama datang.

## Urutan Pembukaan

Kerjakan langkah berikut secara berurutan. Beri tanda pada lembar periksa yang tergantung di samping bar setelah setiap langkah selesai.

1. Nyalakan lampu dan pendingin ruangan.
2. Nyalakan mesin espreso dan tunggu hingga tekanannya stabil.
   - Lampu indikator berubah dari jingga menjadi hijau.
   - Proses ini biasanya memerlukan waktu sekitar dua puluh menit.
3. Bilas *group head* dengan mengalirkan air panas selama beberapa detik.
4. Periksa persediaan susu, gula, dan gelas.
5. Setel gilingan dengan satu seduhan uji (lihat [Dasar Espreso](../menu/recipes/espresso-basics.md#waktu-ekstraksi)).
6. Buka mesin kasir dan hitung uang modal awal.

> [!WARNING]
> *Group head* dan *steam wand* sangat panas setelah mesin menyala. Gunakan lap kering dan jangan pernah mengarahkan *steam wand* kepada orang lain.

Mesin espreso adalah langkah yang paling sering membuat pembukaan terlambat. Alurnya, sejak mesin dinyalakan hingga seduhan pertama yang tepat, adalah sebagai berikut:

```mermaid
flowchart TD
    accTitle: Menyiapkan mesin espreso
    on[Nyalakan mesin] --> green{Indikator hijau?}
    green -- Belum --> wait[Tunggu lima menit lagi]
    wait --> green
    green -- Ya --> flush[Bilas group head]
    flush --> shot[Buat seduhan uji]
    shot --> time{25 sampai 30 detik?}
    time -- Tidak --> grind[Setel gilingan]
    grind --> shot
    time -- Ya --> ready([Siap dibuka])
```

## Kebersihan Bar

Pastikan permukaan bar bersih dan kering sebelum pelanggan pertama datang.

- Lap meja bar dengan larutan pembersih yang sudah diencerkan.
- Ganti air bilasan sendok dan *pitcher*.
- Kosongkan *knock box*.

> [!CAUTION]
> Jangan mencampur dua jenis cairan pembersih. Beberapa campuran dapat menghasilkan gas berbahaya.

Jadwal kebersihan yang lebih lengkap tersedia pada halaman [Jadwal Kebersihan](../operations/cleaning.md).

## Jika Terjadi Kendala

<details>
<summary>Mesin espreso tidak menyala</summary>

Periksa sakelar utama di belakang mesin dan pastikan steker sudah terpasang. Jika mesin tetap tidak menyala, laporkan kepada kepala shif dan gunakan metode seduh manual untuk sementara.

</details>

<details>
<summary>Uang modal awal tidak sesuai</summary>

Hitung ulang bersama rekan kerja. Catat selisihnya pada buku kas dan laporkan kepada kepala shif sebelum kedai dibuka.

</details>
