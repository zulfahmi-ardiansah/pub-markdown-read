---
title: Jadwal Kebersihan
description: Hal yang dibersihkan, seberapa sering, dan siapa yang bertanggung jawab.
sidebarIcon: sparkles
sidebarOrder: 1
---

Alat yang bersih menjaga rasa minuman tetap stabil dan memperpanjang umur mesin. Jadwal berikut membagi pekerjaan kebersihan menjadi tugas harian dan mingguan agar tidak menumpuk pada satu hari.

## Tugas Harian

| No | Tugas | Waktu | Petugas |
| :---: | :--- | :--- | :--- |
| 1 | Lap meja bar dan meja kasir | Setiap jam | *Barista* dan kasir |
| 2 | Bilas *steam wand* setelah dipakai | Setiap pemakaian | *Barista* |
| 3 | Kosongkan *knock box* | Setiap kali penuh | *Barista* |
| 4 | Bersihkan mesin espreso | Saat penutupan | *Barista* senior |
| 5 | Pel lantai bar | Saat penutupan | Seluruh tim |

## Tugas Mingguan

| No | Tugas | Hari | Petugas |
| :---: | :--- | :--- | :--- |
| 1 | Bersihkan lemari pendingin | Senin | Kepala shif pagi |
| 2 | Rendam *portafilter* dan keranjang | Rabu | *Barista* senior |
| 3 | Bersihkan gilingan secara menyeluruh | Jumat | *Barista* senior |
| 4 | Cuci tirai dan lap kain | Minggu | Kepala shif sore |

## Membersihkan Mesin Espreso

Program pembersihan dijalankan pada setiap *group head* dengan keranjang tanpa lubang (*blind basket*).

1. Masukkan setengah sendok teh deterjen mesin ke dalam keranjang tanpa lubang.
2. Pasang *portafilter* dan jalankan program pembersihan otomatis.
3. Lepas *portafilter*, bilas, lalu jalankan program sekali lagi tanpa deterjen.
4. Seduh satu espreso uji dan buang hasilnya.

> [!CAUTION]
> Deterjen mesin bersifat korosif. Gunakan sarung tangan dan simpan wadahnya jauh dari bahan makanan.

## Lembar Pencatatan

Setiap tugas yang selesai dicatat pada aplikasi kedai. Contoh catatan untuk satu hari:

```yaml
tanggal: 2026-01-15
shif: sore
tugas:
  - nama: bersihkan mesin espreso
    petugas: Rani
    selesai: "21.10"
  - nama: pel lantai bar
    petugas: seluruh tim
    selesai: "21.25"
catatan: deterjen mesin tersisa satu wadah
```

<details>
<summary>Deterjen mesin habis</summary>

Jalankan program pembersihan hanya dengan air panas untuk malam itu. Catat pada buku bar dan masukkan deterjen ke daftar pesanan pada halaman [Stok dan Persediaan](index.md).

</details>
