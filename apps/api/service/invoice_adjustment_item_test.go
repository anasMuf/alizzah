package service

import (
	"api/dto"
	"api/model"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// TestInvoiceService_AdjustmentItem_AllowsNegative memastikan baris penyesuaian
// boleh bernilai negatif dan langsung berstatus lunas sehingga bisa dipakai
// untuk mencatat kelebihan bayar tanpa mengubah riwayat pembayaran.
func TestInvoiceService_AdjustmentItem_AllowsNegative(t *testing.T) {
	db := setupManualInvoiceTestDB(t)
	fx := seedManualInvoiceFixture(t, db)
	svc := newTestManualInvoiceService(t, db)

	inv := model.Invoice{StudentID: fx.StudentID, AcademicYearID: fx.ActiveAcademicYear.ID, Type: "manual", Status: "unpaid", TotalAmount: 0}
	require.NoError(t, db.Create(&inv).Error)

	resp, err := svc.AddItem(inv.ID, dto.AddInvoiceItemRequest{
		Name: "Penyesuaian kelebihan bayar", Category: "adjustment", Amount: -50000,
	})
	require.NoError(t, err)
	assert.Equal(t, -50000.0, resp.Amount)
	assert.Equal(t, "paid", resp.Status)
	assert.False(t, resp.IsMandatory, "baris penyesuaian harus bisa dihapus admin")

	var refreshed model.Invoice
	require.NoError(t, db.First(&refreshed, inv.ID).Error)
	assert.Equal(t, -50000.0, refreshed.TotalAmount)
}

// TestInvoiceService_AdjustmentItem_RejectsNonPositiveForOtherCategories
// memastikan kategori selain adjustment tetap harus bernilai positif.
func TestInvoiceService_AdjustmentItem_RejectsNonPositiveForOtherCategories(t *testing.T) {
	db := setupManualInvoiceTestDB(t)
	fx := seedManualInvoiceFixture(t, db)
	svc := newTestManualInvoiceService(t, db)

	inv := model.Invoice{StudentID: fx.StudentID, AcademicYearID: fx.ActiveAcademicYear.ID, Type: "manual", Status: "unpaid", TotalAmount: 0}
	require.NoError(t, db.Create(&inv).Error)

	_, err := svc.AddItem(inv.ID, dto.AddInvoiceItemRequest{
		Name: "Item negatif", Category: "incidental", Amount: -10000,
	})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "harus lebih dari 0")

	_, err = svc.AddItem(inv.ID, dto.AddInvoiceItemRequest{
		Name: "Penyesuaian nol", Category: "adjustment", Amount: 0,
	})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "tidak boleh 0")
}

// TestInvoiceService_UpdateAdjustmentItem_AllowsNegative memastikan nominal
// penyesuaian bisa dikoreksi negatif, sementara item biasa tidak.
func TestInvoiceService_UpdateAdjustmentItem_AllowsNegative(t *testing.T) {
	db := setupManualInvoiceTestDB(t)
	fx := seedManualInvoiceFixture(t, db)
	svc := newTestManualInvoiceService(t, db)

	inv := model.Invoice{StudentID: fx.StudentID, AcademicYearID: fx.ActiveAcademicYear.ID, Type: "manual", Status: "unpaid", TotalAmount: 0}
	require.NoError(t, db.Create(&inv).Error)

	adjustment, err := svc.AddItem(inv.ID, dto.AddInvoiceItemRequest{
		Name: "Penyesuaian", Category: "adjustment", Amount: -20000,
	})
	require.NoError(t, err)

	updated, err := svc.UpdateItem(inv.ID, adjustment.ID, dto.UpdateInvoiceItemRequest{
		Name: "Penyesuaian", Amount: -35000,
	})
	require.NoError(t, err)
	assert.Equal(t, -35000.0, updated.Amount)

	normal := model.InvoiceItem{InvoiceID: inv.ID, Name: "Seragam", Category: "incidental", Amount: 100000}
	require.NoError(t, db.Create(&normal).Error)
	_, err = svc.UpdateItem(inv.ID, normal.ID, dto.UpdateInvoiceItemRequest{
		Name: "Seragam", Amount: -1000,
	})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "harus lebih dari 0")
}
