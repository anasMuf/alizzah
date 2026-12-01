package seeders

import (
	"api/model"
	"log"
	"time"

	"gorm.io/gorm"
)

// daycareCategoryMismatchRow adalah item SPD premium yang tertinggal pada
// invoice siswa yang enrollment aktifnya sudah regular.
type daycareCategoryMismatchRow struct {
	ItemID       uint
	InvoiceID    uint
	StudentID    uint
	Name         string
	Amount       float64
	Month        uint
	Year         uint
	EnrollmentID uint
	StartDate    time.Time
}

// BackfillDaycareCategoryMismatch membersihkan sisa tagihan paket premium pada
// siswa yang sudah di-downgrade ke regular.
//
// Bug yang ditangani: saat downgrade premium → regular pada bulan yang belum
// punya data kehadiran, resync tidak bisa menghitung tarif harian regular
// sehingga item SPD premium lama tertinggal dan tetap menagih tarif premium.
//
// Konservatif & idempotent:
//   - Hanya enrollment aktif berkategori regular.
//   - Hanya item SPD premium (item_key daycare_premium*spd) yang cocok nama.
//   - Hanya item yang belum dibayar (paid_amount = 0) — riwayat pembayaran aman.
//   - Hanya invoice bulanan mulai bulan start_date enrollment.
//
// Total invoice yang terdampak akan dihitung ulang oleh
// BackfillDaycareRegularCleanup yang dijalankan setelah seeder ini.
func BackfillDaycareCategoryMismatch(db *gorm.DB) {
	log.Println("[BackfillDaycareCategoryMismatch] Mulai...")

	var rows []daycareCategoryMismatchRow
	if err := db.Raw(`
		SELECT ii.id AS item_id, ii.invoice_id, i.student_id, ii.name, ii.amount,
		       i.month, i.year, de.id AS enrollment_id, de.start_date
		FROM invoice_items ii
		JOIN invoices i ON i.id = ii.invoice_id AND i.deleted_at IS NULL
		JOIN daycare_enrollments de
		  ON de.student_id = i.student_id
		 AND de.academic_year_id = i.academic_year_id
		 AND de.deleted_at IS NULL
		 AND de.status = 'active'
		 AND de.category = 'regular'
		JOIN fee_configs fc ON fc.academic_year_id = i.academic_year_id
		JOIN fee_config_items fci
		  ON fci.fee_config_id = fc.id
		 AND fci.category = 'daycare'
		 AND fci.item_key LIKE 'daycare_premium%spd'
		WHERE i.type = 'monthly'
		  AND i.month IS NOT NULL
		  AND i.year IS NOT NULL
		  AND ii.category = 'daycare'
		  AND ii.deleted_at IS NULL
		  AND ii.paid_amount = 0
		  AND (ii.name = fci.name OR ii.name LIKE fci.name || ' (%')
	`).Scan(&rows).Error; err != nil {
		log.Printf("[BackfillDaycareCategoryMismatch] Gagal mencari item premium basi: %v", err)
		return
	}

	deleted := 0
	for _, row := range rows {
		// Hanya bulan sejak enrollment (paket baru) dimulai.
		startYear := uint(row.StartDate.Year())
		startMonth := uint(row.StartDate.Month())
		if row.Year < startYear || (row.Year == startYear && row.Month < startMonth) {
			continue
		}

		if err := db.Delete(&model.InvoiceItem{}, row.ItemID).Error; err != nil {
			log.Printf("[BackfillDaycareCategoryMismatch] Gagal hapus item %d (invoice %d): %v", row.ItemID, row.InvoiceID, err)
			continue
		}
		log.Printf("[BackfillDaycareCategoryMismatch] ✓ invoice=%d student=%d hapus item premium id=%d %q (Rp %.0f)",
			row.InvoiceID, row.StudentID, row.ItemID, row.Name, row.Amount)
		deleted++
	}

	if deleted == 0 {
		log.Println("[BackfillDaycareCategoryMismatch] Tidak ada item premium basi pada enrollment regular")
		return
	}
	log.Printf("[BackfillDaycareCategoryMismatch] Selesai: %d item premium basi dihapus", deleted)
}
