# Epic: Jumlah Hari Fasilitas Default 0 (Tidak Mengikuti Hari Efektif)

> **Status:** Implemented
> **Priority:** P1

## 1. Masalah

Halaman fasilitas (`administrasi/fasilitas/$facilityId` — tab **Pengaturan** dan
**Jumlah Hari Bulanan**) menampilkan jumlah hari fasilitas yang berasal dari hari
efektif rombel/jenjang pada bulan tsb. Akibatnya fasilitas `per_day` (mis. Antar
Jemput) otomatis tertagih sejumlah hari efektif, padahal pemakaian fasilitas
bersifat manual per siswa per bulan.

## 2. Keputusan

| # | Keputusan |
|---|-----------|
| 1 | **Generate tidak lagi memakai hari efektif** untuk fasilitas `per_day`. Default 0 hari. |
| 2 | **0 hari = tidak ada item**. Item fasilitas baru dibuat saat admin mengisi hari > 0. Tidak ada item Rp 0 dan tidak ada baris exclusion otomatis. |
| 3 | **Data lama di-reset**: item fasilitas `per_day` yang **belum dibayar** dihapus lewat script migrasi; item yang sudah dibayar tidak disentuh. |
| 4 | Perubahan berlaku di tab **Pengaturan** + **Jumlah Hari Bulanan** pada halaman fasilitas. |

## 3. Requirements (IMMUTABLE)

- **R.1**: Generate invoice bulanan (`GenerateMonthly`) dan penambahan fasilitas
  (`AddFacilityToMonthlyRange`/`RestoreFacilityItemToMonthly`) **tidak** membuat
  item fasilitas `per_day`.
- **R.2**: Daftar siswa per fasilitas mengembalikan `current_month_days = 0` dan
  `invoice_id` (bila invoice bulan tsb ada), sehingga kolom hari bisa diedit.
- **R.3**: Mengisi hari `N >= 1` pada bulan tanpa item **membuat** item fasilitas
  dengan tarif zona efektif bulan tsb (override `month-zone` ?: zona default),
  lalu menghitung ulang total invoice.
- **R.4**: Mengubah hari efektif **tidak** lagi mengubah item fasilitas
  (`RecalculateInfaqHarian` hanya menyentuh infaq & tabungan wajib).
- **R.5**: Hari `0` tetap berarti skip bulan (perilaku epic
  `input-hari-0-fasilitas-antar-jemput`), tetapi default tanpa aksi tidak
  membuat exclusion.
- **R.6**: Fasilitas flat/fixed tidak berubah perilakunya.

## 4. Implementasi

| Area | File | Perubahan |
|------|------|-----------|
| Generate | `apps/api/service/invoice_generate_service.go` | `GenerateMonthly` & `addFacilityItemToMonthly` skip `per_day`; blok facility di `RecalculateInfaqHarian` dihapus |
| Fasilitas | `apps/api/service/facility_service.go` | `GetStudentsByFacility` default 0 + `invoice_id`; `SetMonthDays` membuat item bila belum ada; `GetCurrentMonthDays` `default_days = 0` |
| Frontend | `apps/dashboard/.../fasilitas/$facilityId.tsx` | Edit hari berbasis `invoice_id`; teks default 0 |
| Data lama | `scripts/reset_facility_perday_zero.sql` | Hapus item `per_day` unpaid + recalc invoice |

## 5. Edge Cases

- Bulan tanpa invoice → kolom hari tidak bisa diedit (pesan lama "belum ada tagihan").
- Bulan ter-skip lalu diisi `N` → skip dicabut, item dibuat dengan `N` hari.
- Item fasilitas yang sudah dibayar → tidak dapat diubah/di-reset.
- Ganti zona bulan tanpa item → override tersimpan; item memakai zona tsb saat hari diisi.
- Regenerate/sync ulang → tetap tidak menambah item `per_day`.
- Bulan di luar rentang enrollment → tidak diedit (guard `monthWithinEnrollment`).

## 6. Anti-Patterns (FORBIDDEN)

- ❌ Membuat item fasilitas `per_day` bernominal Rp 0 (0 = tidak ada item).
- ❌ Mengisi hari fasilitas otomatis dari `effective_days` pada generate/recalc.
- ❌ Menghapus item fasilitas yang sudah dibayar saat reset data.
- ❌ Menambahkan exclusion otomatis untuk kondisi default (tanpa aksi admin).
