-- ============================================================
-- Reset: Jumlah hari fasilitas per_day kembali ke default 0
-- ============================================================
-- Perilaku baru: item fasilitas per_day TIDAK lagi dibuat dari hari efektif.
-- Default 0 hari berarti tidak ada item sama sekali; item dibuat saat admin
-- mengisi jumlah hari di halaman fasilitas.
--
-- Script ini membersihkan data lama: menghapus item fasilitas per_day yang
-- BELUM dibayar (paid_amount = 0). Item yang sudah dibayar TIDAK disentuh.
-- Item flat/fixed (quantity NULL) juga tidak disentuh.
--
-- ⚠️  DESTRUKTIF untuk item unpaid. Backup dulu:
--   pg_dump -t invoices -t invoice_items > backup_reset_facility_days.sql
--
-- Jalankan di alizzah_test dulu, lalu production.
-- ============================================================

BEGIN;

-- ── 0) PREVIEW: item yang akan dihapus ────────────────────────────────────
SELECT ii.id,
       i.student_id,
       s.full_name,
       ii.name,
       ii.quantity,
       ii.unit_price,
       ii.amount,
       i.month,
       i.year
FROM invoice_items ii
JOIN invoices i ON i.id = ii.invoice_id
JOIN students s ON s.id = i.student_id
WHERE ii.category = 'facility'
  AND ii.deleted_at IS NULL
  AND i.deleted_at IS NULL
  AND ii.paid_amount = 0
  AND ii.quantity IS NOT NULL
  AND ii.unit_price IS NOT NULL
ORDER BY i.student_id, i.year, i.month, ii.id;

-- ── 1) Kumpulkan invoice terdampak SEBELUM menghapus item ─────────────────
CREATE TEMP TABLE _reset_facility_invoices AS
SELECT DISTINCT ii.invoice_id
FROM invoice_items ii
JOIN invoices i ON i.id = ii.invoice_id
WHERE ii.category = 'facility'
  AND ii.deleted_at IS NULL
  AND i.deleted_at IS NULL
  AND ii.paid_amount = 0
  AND ii.quantity IS NOT NULL
  AND ii.unit_price IS NOT NULL;

-- ── 2) Hapus item fasilitas per_day yang belum dibayar ────────────────────
DELETE FROM invoice_items ii
USING invoices i
WHERE ii.invoice_id = i.id
  AND ii.category = 'facility'
  AND ii.deleted_at IS NULL
  AND i.deleted_at IS NULL
  AND ii.paid_amount = 0
  AND ii.quantity IS NOT NULL
  AND ii.unit_price IS NOT NULL;

-- ── 3) Hitung ulang total & status invoice terdampak ──────────────────────
-- LEFT JOIN agar invoice yang seluruh itemnya terhapus tetap di-reset ke 0.
UPDATE invoices i
SET total_amount = COALESCE(agg.new_total, 0),
    paid_amount  = COALESCE(agg.new_paid, 0),
    status = CASE
        WHEN COALESCE(agg.new_paid, 0) = 0 THEN 'unpaid'
        WHEN COALESCE(agg.new_paid, 0) >= COALESCE(agg.new_total, 0) THEN 'paid'
        ELSE 'partial'
    END
FROM _reset_facility_invoices t
LEFT JOIN (
    SELECT ii.invoice_id,
           COALESCE(SUM(ii.amount), 0)      AS new_total,
           COALESCE(SUM(ii.paid_amount), 0) AS new_paid
    FROM invoice_items ii
    WHERE ii.deleted_at IS NULL
    GROUP BY ii.invoice_id
) agg ON agg.invoice_id = t.invoice_id
WHERE i.id = t.invoice_id;

-- ── 4) Cleanup ────────────────────────────────────────────────────────────
DROP TABLE IF EXISTS _reset_facility_invoices;

COMMIT;

-- ============================================================
-- Verifikasi setelah COMMIT (jalankan manual):
-- ============================================================
-- Harus 0: sisa item fasilitas per_day unpaid.
-- SELECT COUNT(*) AS sisa
-- FROM invoice_items
-- WHERE category = 'facility'
--   AND deleted_at IS NULL
--   AND paid_amount = 0
--   AND quantity IS NOT NULL
--   AND unit_price IS NOT NULL;
--
-- Cek invoice terdampak:
-- SELECT i.student_id, i.month, i.year, i.status, i.total_amount, i.paid_amount
-- FROM invoices i
-- WHERE i.deleted_at IS NULL AND i.type = 'monthly'
-- ORDER BY i.student_id, i.year, i.month;
