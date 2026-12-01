package service

import (
	"api/dto"
	"api/model"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// seedPremiumEnrollmentForDowngrade menyiapkan enrollment premium slot 10-13
// KB-TK beserta fee item SPD premium & regular, serta kehadiran bulanan
// Oktober 2025 (2 hari). Dipakai untuk menguji perubahan paket premium → regular.
func seedPremiumEnrollmentForDowngrade(t *testing.T, db *gorm.DB, fx exclusionInvoiceFixture) model.DaycareEnrollment {
	t.Helper()

	var fc model.FeeConfig
	require.NoError(t, db.Where("academic_year_id = ?", fx.AcademicYear.ID).First(&fc).Error)
	require.NoError(t, db.Create(&model.FeeConfigItem{
		FeeConfigID: fc.ID, Category: "daycare", ItemKey: "daycare_premium_1013_kbtk_spd",
		Name: "SPD Premium 10-13", Level: "all", Gender: "all", Amount: 300000, Unit: "fixed",
	}).Error)
	seedDaycareSPDFeeItems(t, db, fx.AcademicYear.ID)

	de := model.DaycareEnrollment{
		StudentID:      fx.StudentID,
		AcademicYearID: fx.AcademicYear.ID,
		PackageType:    "premium_1013_kbtk",
		Category:       "premium",
		TimeSlot:       "10-13",
		AgeGroup:       "kbtk",
		StartDate:      time.Date(2025, 8, 1, 0, 0, 0, 0, time.UTC),
		Status:         "active",
		CreatedBy:      1,
	}
	require.NoError(t, db.Create(&de).Error)

	require.NoError(t, db.Create(&model.DaycareMonthlyAttendance{
		StudentID:      fx.StudentID,
		AcademicYearID: fx.AcademicYear.ID,
		Month:          10,
		Year:           2025,
		SPDDays:        2,
		CreatedBy:      1,
	}).Error)

	return de
}

// seedDaycareInitialInvoice membuat invoice Biaya Awal daycare beserta item-nya.
// paidAmount > 0 mensimulasikan Biaya Awal yang sudah dibayar.
func seedDaycareInitialInvoice(t *testing.T, db *gorm.DB, studentID, ayID uint, paidAmount float64) model.Invoice {
	t.Helper()

	inv := model.Invoice{
		StudentID:      studentID,
		AcademicYearID: ayID,
		Type:           "daycare_initial",
		Status:         "unpaid",
		TotalAmount:    400000,
		PaidAmount:     paidAmount,
		Notes:          "Biaya awal pendaftaran daycare",
	}
	if paidAmount > 0 {
		inv.Status = "paid"
	}
	require.NoError(t, db.Create(&inv).Error)

	status := "unpaid"
	if paidAmount > 0 {
		status = "paid"
	}
	require.NoError(t, db.Create(&model.InvoiceItem{
		InvoiceID: inv.ID, Name: "Biaya Awal Daycare Premium", Category: "daycare",
		Amount: 400000, PaidAmount: paidAmount, Status: status,
	}).Error)

	return inv
}

// Regresi: saat downgrade premium → regular, invoice Biaya Awal yang belum
// dibayar boleh dihapus, dan tagihan bulanan premium diganti tarif regular.
func TestDaycareUpdate_PremiumToRegular_RemovesUnpaidInitialAndResyncsMonthly(t *testing.T) {
	db := setupBillingExclusionInvoiceTestDB(t)
	fx := seedExclusionInvoiceFixture(t, db)
	de := seedPremiumEnrollmentForDowngrade(t, db, fx)

	var octInv model.Invoice
	require.NoError(t, db.Where("student_id = ? AND academic_year_id = ? AND month = ? AND year = ?",
		fx.StudentID, fx.AcademicYear.ID, 10, 2025).First(&octInv).Error)
	require.NoError(t, db.Create(&model.InvoiceItem{
		InvoiceID: octInv.ID, Name: "SPD Premium 10-13", Category: "daycare", Amount: 300000,
	}).Error)

	initial := seedDaycareInitialInvoice(t, db, fx.StudentID, fx.AcademicYear.ID, 0)

	svc := newDaycareSvc(t, db, newTestInvoiceGen(t, db))
	_, err := svc.Update(de.ID, dto.CreateDaycareEnrollmentRequest{
		StudentID:      fx.StudentID,
		AcademicYearID: fx.AcademicYear.ID,
		Category:       "regular",
		TimeSlot:       "10-13",
		AgeGroup:       "kbtk",
		StartDate:      "2025-08-01",
	})
	require.NoError(t, err)

	var initialCount int64
	require.NoError(t, db.Model(&model.Invoice{}).Where("id = ?", initial.ID).Count(&initialCount).Error)
	assert.Equal(t, int64(0), initialCount, "Biaya Awal unpaid harus dihapus saat downgrade")

	var octItems []model.InvoiceItem
	require.NoError(t, db.Where("invoice_id = ? AND category = ?", octInv.ID, "daycare").Find(&octItems).Error)
	require.Len(t, octItems, 1, "hanya item SPD regular yang tersisa")
	assert.Contains(t, octItems[0].Name, "10-13")
	assert.Equal(t, 20000.0, octItems[0].Amount, "2 hari x tarif regular 10-13 (10.000)")
}

// Regresi: downgrade tidak boleh mengubah riwayat tagihan Biaya Awal yang sudah
// dibayar — invoice maupun item pembayarannya harus tetap utuh.
func TestDaycareUpdate_PremiumToRegular_KeepsPaidInitialInvoice(t *testing.T) {
	db := setupBillingExclusionInvoiceTestDB(t)
	fx := seedExclusionInvoiceFixture(t, db)
	de := seedPremiumEnrollmentForDowngrade(t, db, fx)

	initial := seedDaycareInitialInvoice(t, db, fx.StudentID, fx.AcademicYear.ID, 400000)

	svc := newDaycareSvc(t, db, newTestInvoiceGen(t, db))
	_, err := svc.Update(de.ID, dto.CreateDaycareEnrollmentRequest{
		StudentID:      fx.StudentID,
		AcademicYearID: fx.AcademicYear.ID,
		Category:       "regular",
		TimeSlot:       "10-13",
		AgeGroup:       "kbtk",
		StartDate:      "2025-08-01",
	})
	require.NoError(t, err)

	var kept model.Invoice
	require.NoError(t, db.First(&kept, initial.ID).Error,
		"invoice Biaya Awal yang sudah dibayar tidak boleh terhapus")
	assert.Equal(t, 400000.0, kept.PaidAmount)
	assert.Equal(t, "paid", kept.Status)

	var items []model.InvoiceItem
	require.NoError(t, db.Where("invoice_id = ?", initial.ID).Find(&items).Error)
	require.Len(t, items, 1)
	assert.Equal(t, 400000.0, items[0].PaidAmount, "riwayat pembayaran Biaya Awal harus tetap utuh")
}

// Regresi: downgrade ke regular pada bulan yang BELUM punya data kehadiran tetap
// harus menghentikan tagihan premium yang belum dibayar (paket tersebut sudah
// tidak berlaku), bukan membiarkannya menagih 300.000.
func TestDaycareUpdate_PremiumToRegular_NoAttendanceRemovesStalePremiumSPD(t *testing.T) {
	db := setupBillingExclusionInvoiceTestDB(t)
	fx := seedExclusionInvoiceFixture(t, db)
	de := seedPremiumEnrollmentForDowngrade(t, db, fx)

	// Simulasikan belum ada kehadiran sama sekali untuk bulan Oktober.
	require.NoError(t, db.Where("student_id = ?", fx.StudentID).Delete(&model.DaycareMonthlyAttendance{}).Error)

	var octInv model.Invoice
	require.NoError(t, db.Where("student_id = ? AND academic_year_id = ? AND month = ? AND year = ?",
		fx.StudentID, fx.AcademicYear.ID, 10, 2025).First(&octInv).Error)
	stale := model.InvoiceItem{
		InvoiceID: octInv.ID, Name: "SPD Premium 10-13", Category: "daycare",
		Amount: 300000,
	}
	require.NoError(t, db.Create(&stale).Error)

	svc := newDaycareSvc(t, db, newTestInvoiceGen(t, db))
	_, err := svc.Update(de.ID, dto.CreateDaycareEnrollmentRequest{
		StudentID:      fx.StudentID,
		AcademicYearID: fx.AcademicYear.ID,
		Category:       "regular",
		TimeSlot:       "10-13",
		AgeGroup:       "kbtk",
		StartDate:      "2025-08-01",
	})
	require.NoError(t, err)

	var count int64
	require.NoError(t, db.Model(&model.InvoiceItem{}).Where("id = ?", stale.ID).Count(&count).Error)
	assert.Equal(t, int64(0), count, "item premium unpaid harus dihapus meski belum ada kehadiran")

	var refreshed model.Invoice
	require.NoError(t, db.First(&refreshed, octInv.ID).Error)
	assert.Equal(t, 0.0, refreshed.TotalAmount)
}

// Regresi: item bulanan yang sudah dibayar tidak boleh dihapus atau diubah
// nominalnya saat paket berubah.
func TestDaycareUpdate_PremiumToRegular_KeepsPaidMonthlyItems(t *testing.T) {
	db := setupBillingExclusionInvoiceTestDB(t)
	fx := seedExclusionInvoiceFixture(t, db)
	de := seedPremiumEnrollmentForDowngrade(t, db, fx)

	var sepInv model.Invoice
	require.NoError(t, db.Where("student_id = ? AND academic_year_id = ? AND month = ? AND year = ?",
		fx.StudentID, fx.AcademicYear.ID, 9, 2025).First(&sepInv).Error)
	paidItem := model.InvoiceItem{
		InvoiceID: sepInv.ID, Name: "SPD Premium 10-13", Category: "daycare",
		Amount: 300000, PaidAmount: 300000, Status: "paid",
	}
	require.NoError(t, db.Create(&paidItem).Error)

	svc := newDaycareSvc(t, db, newTestInvoiceGen(t, db))
	_, err := svc.Update(de.ID, dto.CreateDaycareEnrollmentRequest{
		StudentID:      fx.StudentID,
		AcademicYearID: fx.AcademicYear.ID,
		Category:       "regular",
		TimeSlot:       "10-13",
		AgeGroup:       "kbtk",
		StartDate:      "2025-08-01",
	})
	require.NoError(t, err)

	var kept model.InvoiceItem
	require.NoError(t, db.First(&kept, paidItem.ID).Error, "item bulanan yang sudah dibayar tidak boleh hilang")
	assert.Equal(t, 300000.0, kept.PaidAmount)
	assert.Equal(t, 300000.0, kept.Amount, "nominal item yang sudah dibayar tidak boleh diubah")
	assert.Contains(t, kept.Name, "SPD Premium")
}

// Regresi: item premium yang dibayar SEBAGIAN saat downgrade tidak boleh
// menagih ganda. Nominal yang sudah dibayar dikreditkan ke tagihan regular,
// sedangkan paid_amount dan status pembayarannya tetap utuh.
func TestDaycareUpdate_PremiumToRegular_CreditsPartiallyPaidSPD(t *testing.T) {
	db := setupBillingExclusionInvoiceTestDB(t)
	fx := seedExclusionInvoiceFixture(t, db)
	de := seedPremiumEnrollmentForDowngrade(t, db, fx)

	var octInv model.Invoice
	require.NoError(t, db.Where("student_id = ? AND academic_year_id = ? AND month = ? AND year = ?",
		fx.StudentID, fx.AcademicYear.ID, 10, 2025).First(&octInv).Error)
	partial := model.InvoiceItem{
		InvoiceID: octInv.ID, Name: "SPD Premium 10-13", Category: "daycare",
		Amount: 300000, PaidAmount: 10000, Status: "partial",
	}
	require.NoError(t, db.Create(&partial).Error)

	svc := newDaycareSvc(t, db, newTestInvoiceGen(t, db))
	_, err := svc.Update(de.ID, dto.CreateDaycareEnrollmentRequest{
		StudentID:      fx.StudentID,
		AcademicYearID: fx.AcademicYear.ID,
		Category:       "regular",
		TimeSlot:       "10-13",
		AgeGroup:       "kbtk",
		StartDate:      "2025-08-01",
	})
	require.NoError(t, err)

	// Item lama dipertahankan dengan paid_amount utuh, sisa tagihan paket lama dipangkas.
	var frozen model.InvoiceItem
	require.NoError(t, db.First(&frozen, partial.ID).Error, "item parsial tidak boleh hilang")
	assert.Equal(t, 10000.0, frozen.PaidAmount, "riwayat pembayaran harus tetap utuh")
	assert.Equal(t, 10000.0, frozen.Amount, "sisa tagihan paket lama harus dihentikan")
	assert.Equal(t, "paid", frozen.Status)

	// Tagihan paket baru = tarif regular (2 hari x 10.000) - kredit 10.000 = 10.000.
	var regularItems []model.InvoiceItem
	require.NoError(t, db.Where("invoice_id = ? AND category = ? AND id != ?", octInv.ID, "daycare", partial.ID).
		Find(&regularItems).Error)
	require.Len(t, regularItems, 1)
	assert.Contains(t, regularItems[0].Name, "10-13")
	assert.Equal(t, 10000.0, regularItems[0].Amount, "kredit pembayaran lama harus mengurangi tarif baru")

	var refreshed model.Invoice
	require.NoError(t, db.First(&refreshed, octInv.ID).Error)
	assert.Equal(t, 20000.0, refreshed.TotalAmount, "total bulan = tarif paket baru")
	assert.Equal(t, 10000.0, refreshed.PaidAmount)
}

// Regresi: saat pembayaran lama melebihi tagihan paket baru, selisihnya dicatat
// sebagai baris penyesuaian negatif (kategori adjustment) sehingga invoice
// menampilkan kelebihan bayar tanpa mengubah riwayat pembayaran.
func TestDaycareUpdate_PremiumToRegular_RecordsOverpaymentAdjustment(t *testing.T) {
	db := setupBillingExclusionInvoiceTestDB(t)
	fx := seedExclusionInvoiceFixture(t, db)
	de := seedPremiumEnrollmentForDowngrade(t, db, fx)

	var octInv model.Invoice
	require.NoError(t, db.Where("student_id = ? AND academic_year_id = ? AND month = ? AND year = ?",
		fx.StudentID, fx.AcademicYear.ID, 10, 2025).First(&octInv).Error)
	partial := model.InvoiceItem{
		InvoiceID: octInv.ID, Name: "SPD Premium 10-13", Category: "daycare",
		Amount: 300000, PaidAmount: 100000, Status: "partial",
	}
	require.NoError(t, db.Create(&partial).Error)

	svc := newDaycareSvc(t, db, newTestInvoiceGen(t, db))
	_, err := svc.Update(de.ID, dto.CreateDaycareEnrollmentRequest{
		StudentID:      fx.StudentID,
		AcademicYearID: fx.AcademicYear.ID,
		Category:       "regular",
		TimeSlot:       "10-13",
		AgeGroup:       "kbtk",
		StartDate:      "2025-08-01",
	})
	require.NoError(t, err)

	var frozen model.InvoiceItem
	require.NoError(t, db.First(&frozen, partial.ID).Error)
	assert.Equal(t, 100000.0, frozen.PaidAmount, "riwayat pembayaran tetap utuh")
	assert.Equal(t, 100000.0, frozen.Amount)

	var adjustment model.InvoiceItem
	require.NoError(t, db.Where("invoice_id = ? AND category = ?", octInv.ID, "adjustment").First(&adjustment).Error,
		"kelebihan bayar harus tercatat sebagai baris penyesuaian")
	assert.Equal(t, -80000.0, adjustment.Amount, "100.000 dibayar - 20.000 tagihan baru")
	assert.Equal(t, "paid", adjustment.Status)
	assert.False(t, adjustment.IsMandatory, "baris penyesuaian boleh dihapus admin")

	var refreshed model.Invoice
	require.NoError(t, db.First(&refreshed, octInv.ID).Error)
	assert.Equal(t, 20000.0, refreshed.TotalAmount)
	assert.Equal(t, 100000.0, refreshed.PaidAmount)
	assert.Equal(t, "paid", refreshed.Status)
}

// Regresi: perpindahan slot regular dengan item SPD yang sudah dibayar sebagian
// juga tidak boleh menagih ganda.
func TestDaycareUpdate_RegularSlotChangeCreditsPartiallyPaidSPD(t *testing.T) {
	db := setupBillingExclusionInvoiceTestDB(t)
	fx := seedExclusionInvoiceFixture(t, db)
	seedDaycareSPDFeeItems(t, db, fx.AcademicYear.ID)
	de := seedRegularDaycare(t, db, fx, "10-13", 2)

	invoiceGen := newTestInvoiceGen(t, db)
	require.NoError(t, invoiceGen.GenerateDaycareMonthlyInvoices(dto.GenerateDaycareMonthlyParams{
		StudentID: fx.StudentID, AcademicYearID: fx.AcademicYear.ID, Month: 10, Year: 2025,
	}))

	inv := findInvoice(t, db, fx.StudentID, fx.AcademicYear.ID, 10, 2025)
	var oldItem model.InvoiceItem
	require.NoError(t, db.Where("invoice_id = ? AND category = ?", inv.ID, "daycare").First(&oldItem).Error)
	require.NoError(t, db.Model(&oldItem).Updates(map[string]interface{}{
		"paid_amount": 5000.0,
		"status":      "partial",
	}).Error)

	svc := newDaycareSvc(t, db, invoiceGen)
	_, err := svc.Update(de.ID, dto.CreateDaycareEnrollmentRequest{
		StudentID:      fx.StudentID,
		AcademicYearID: fx.AcademicYear.ID,
		Category:       "regular",
		TimeSlot:       "10-15",
		AgeGroup:       "kbtk",
		StartDate:      "2025-08-01",
	})
	require.NoError(t, err)

	var frozen model.InvoiceItem
	require.NoError(t, db.First(&frozen, oldItem.ID).Error)
	assert.Equal(t, 5000.0, frozen.PaidAmount)
	assert.Equal(t, 5000.0, frozen.Amount, "sisa tagihan slot lama dipangkas ke nilai yang sudah dibayar")

	var refreshed model.Invoice
	require.NoError(t, db.First(&refreshed, inv.ID).Error)
	assert.Equal(t, 30000.0, refreshed.TotalAmount, "total = 2 hari x tarif slot baru (15.000)")
	assert.Equal(t, 5000.0, refreshed.PaidAmount)
}
