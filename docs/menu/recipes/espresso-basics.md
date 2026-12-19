---
title: Dasar Espreso
description: Takaran, gilingan, dan waktu ekstraksi untuk satu espreso yang seimbang.
icon: flame
sidebarOrder: 1
---

Espreso merupakan dasar hampir seluruh minuman kopi di Kafe Lentera. Kualitas satu seduhan ditentukan oleh tiga hal, yaitu takaran, ukuran gilingan, dan waktu ekstraksi.

![Alur membuat espreso: takar, giling, padatkan, ekstraksi](img/espresso-flow.svg)

## Rasio Seduh

Rasio seduh membandingkan berat bubuk kopi dengan berat espreso yang dihasilkan. Kafe Lentera menggunakan rasio 1:2 sebagai titik awal.

| No | Jenis | Takaran | Hasil | Rasio |
| :---: | :--- | ---: | ---: | :---: |
| 1 | Tunggal | 9 g | 18 g | 1:2 |
| 2 | Ganda | 18 g | 36 g | 1:2 |
| 3 | *Ristretto* | 18 g | 27 g | 1:1,5 |

Angka kedua pada rasio diperoleh dengan membagi hasil dengan takaran:

$$\text{Rasio} = \frac{\text{Hasil}}{\text{Takaran}} = \frac{36}{18} = 2$$

### Gilingan

Gilingan yang terlalu halus membuat aliran lambat dan rasa pahit. Gilingan yang terlalu kasar membuat aliran cepat dan rasa asam. Ubah setelan gilingan satu langkah setiap kali, lalu lakukan uji seduh kembali.

### Waktu Ekstraksi

Waktu ekstraksi dihitung sejak tombol seduh ditekan hingga berat target tercapai. Targetnya adalah 25 sampai 30 detik.

> [!NOTE]
> Catat hasil penyetelan pagi pada buku bar agar shif berikutnya dapat memulai dari setelan yang sama.

## Mencicipi Hasil Seduhan

Cicipi satu seduhan uji setiap pagi dan setiap kali biji kopi baru dibuka. Tabel berikut membantu menentukan setelan yang perlu diubah.

| No | Rasa | Kemungkinan Penyebab | Perbaikan |
| :---: | :--- | :--- | :--- |
| 1 | Asam dan tipis | Ekstraksi kurang | Haluskan gilingan satu langkah |
| 2 | Pahit dan kering | Ekstraksi berlebih | Kasarkan gilingan satu langkah |
| 3 | Encer dan berair | Takaran terlalu sedikit | Periksa berat bubuk kopi |
| 4 | Seimbang dan manis | Setelan sudah tepat | Catat setelan pada buku bar |

## Kartu Resep Digital

Resep juga disimpan pada aplikasi resep kedai dengan format berikut.

```json
{
  "code": "ESP-02",
  "name": "Espreso ganda",
  "dose_g": 18,
  "yield_g": 36,
  "time_s": [25, 30],
  "temperature_c": 93
}
```

Lanjutkan ke halaman [Minuman Susu](milk-drinks.md) untuk resep minuman berbasis espreso dan susu.
