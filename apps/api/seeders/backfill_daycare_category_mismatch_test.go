package seeders

import (
	"api/model"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// seedDaycareCategoryMismatchBase menyiapkan AY + siswa + enrollment regular
// (mulai 2025-08-01) + fee item premium/regular, dan mengembalikan helper untuk
// membuat invoice bulanan beserta item SPD premium.
func seedDaycareCategoryMismatchBase(t *testing.T, db *gorm.DB) func(month, year uint, paidAmount float64) model.InvoiceItem {
	t.Helper()

	user := model.User{Email: "admin@test.com", Password: "h", Role: "superadmin", FullName: "Admin"}
	require.NoError(t, db.Create(&user).Error)

	ay := model.AcademicYear{
		Name: "2025/2026", StartDate: time.Date(2025, 7, 14, 0, 0, 0, 0, time.UTC),
		EndDate: time.Date(2026, 6, 30, 0, 0, 0, 0, time.UTC), IsActive: true,
	}
	require.NoError(t, db.Create(&ay).Error)

	student := model.Student{FullName: "Anak Test", Gender: "P", Status: "active"}
	require.NoError(t, db.Create(&student).Error)

	fc := model.FeeConfig{AcademicYearID: ay.ID}
	require.NoError(t, db.Create(&fc).Error)
	require.NoError(t, db.Create(&model.FeeConfigItem{
		FeeConfigID: fc.ID, Category: "daycare", ItemKey: "daycare_premium_1013_under3_spd",
		Name: "SPD Premium 10-13 <3th", Level: "all", Gender: "all", Amount: 300000, Unit: "fixed",
	}).Error)
	require.NoError(t, db.Create(&model.FeeConfigItem{
		FeeConfigID: fc.ID, Category: "daycare", ItemKey: "daycare_regular_1013_under3_daily",
		Name: "SPD Regular 10-13 <3th", Level: "all", Gender: "all", Amount: 15000, Unit: "per_day",
	}).Error)

	require.NoError(t, db.Create(&model.DaycareEnrollment{
		StudentID: student.ID, AcademicYearID: ay.ID, PackageType: "regular_1013_under3",
		Category: "regular", TimeSlot: "10-13", AgeGroup: "under3",
		StartDate: time.Date(2025, 8, 1, 0, 0, 0, 0, time.UTC), Status: "active", CreatedBy: user.ID,
	}).Error)

	return func(month, year uint, paidAmount float64) model.InvoiceItem {
		inv := model.Invoice{
			StudentID: student.ID, AcademicYearID: ay.ID, Type: "monthly",
			Month: &month, Year: &year, Status: "unpaid",
		}
		require.NoError(t, db.Create(&inv).Error)

		status := "unpaid"
		if paidAmount > 0 {
			status = "paid"
		}
		item := model.InvoiceItem{
			InvoiceID: inv.ID, Name: "SPD Premium 10-13 <3th", Category: "daycare",
			Amount: 300000, PaidAmount: paidAmount, Status: status,
		}
		require.NoError(t, db.Create(&item).Error)
		return item
	}
}

// Backfill harus menghapus SPD premium unpaid pada enrollment yang sudah regular,
// tetapi mempertahankan item yang sudah dibayar dan bulan sebelum mulai enrollment.
func TestBackfillDaycareCategoryMismatch_RemovesStalePremiumKeepsPaid(t *testing.T) {
	db := setupDaycareSeederTestDB(t)
	createInvoice := seedDaycareCategoryMismatchBase(t, db)

	stale := createInvoice(10, 2025, 0)
	paid := createInvoice(11, 2025, 300000)
	beforeStart := createInvoice(7, 2025, 0)

	BackfillDaycareCategoryMismatch(db)

	var count int64
	require.NoError(t, db.Model(&model.InvoiceItem{}).Where("id = ?", stale.ID).Count(&count).Error)
	assert.Equal(t, int64(0), count, "SPD premium unpaid setelah downgrade harus dihapus")

	require.NoError(t, db.Model(&model.InvoiceItem{}).Where("id = ?", paid.ID).Count(&count).Error)
	assert.Equal(t, int64(1), count, "item yang sudah dibayar tidak boleh dihapus")

	require.NoError(t, db.Model(&model.InvoiceItem{}).Where("id = ?", beforeStart.ID).Count(&count).Error)
	assert.Equal(t, int64(1), count, "bulan sebelum start_date enrollment tidak disentuh")
}
