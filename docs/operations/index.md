---
title: Stok dan Persediaan
description: Cara mencatat, memeriksa, dan memesan ulang bahan baku kedai.
sidebarIcon: package
---

Bahan baku yang selalu tersedia menjaga seluruh menu tetap dapat dipesan sepanjang hari. Halaman ini menjelaskan cara menghitung stok, kapan bahan harus dipesan kembali, dan cara menyimpannya.

## Pencatatan Harian

Stok bahan utama dihitung setiap malam setelah kedai tutup. Hasil hitungan dimasukkan ke lembar stok dan diekspor dalam format CSV.

```csv
tanggal,bahan,satuan,sisa,batas_pesan
2026-01-15,biji kopi espreso,kg,3.5,5
2026-01-15,susu segar,liter,12,10
2026-01-15,sirop pandan,botol,2,3
```

## Batas Pemesanan Ulang

Setiap bahan memiliki batas pemesanan ulang. Bahan harus dipesan kembali apabila sisa stok berada di bawah batas tersebut.

| No | Bahan | Satuan | Batas Pesan | Waktu Kirim |
| :---: | :--- | :--- | ---: | :--- |
| 1 | Biji kopi espreso | kg | 5 | 2 hari |
| 2 | Susu segar | liter | 10 | 1 hari |
| 3 | Sirop pandan | botol | 3 | 3 hari |
| 4 | Gelas sekali pakai | pak | 4 | 2 hari |

> [!CAUTION]
> Susu yang sudah dibuka wajib dibuang setelah tiga hari, meskipun tanggal kedaluwarsa pada kemasan belum terlewati.

## Penyimpanan

- Simpan biji kopi dalam wadah kedap udara, jauh dari sinar matahari.
- Letakkan susu baru di bagian belakang lemari pendingin agar stok lama terpakai lebih dulu.
- Beri label tanggal buka pada setiap botol sirop.

Prosedur akhir hari dijelaskan pada halaman [Penutupan Kedai](closing.md), sedangkan pembersihan lemari pendingin tercantum pada [Jadwal Kebersihan](cleaning.md).
