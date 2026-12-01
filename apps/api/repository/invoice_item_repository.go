package repository

import (
	"api/model"

	"gorm.io/gorm"
)

type InvoiceItemRepository interface {
	FindByInvoiceID(invoiceID uint) ([]model.InvoiceItem, error)
	FindByID(id uint) (*model.InvoiceItem, error)
	FindUnpaidByInvoiceID(invoiceID uint) ([]model.InvoiceItem, error)
	FindByInvoiceAndCategory(invoiceID uint, category string) (*model.InvoiceItem, error)
	ExistsByNameAndCategory(invoiceID uint, name, category string) (bool, error)
	Create(item *model.InvoiceItem) error
	BulkCreate(items []model.InvoiceItem) error
	// BulkCreateNonMandatoryItems menyisipkan item lalu memaksa is_mandatory=false.
	// Diperlukan karena GORM selalu mengecualikan field bernilai zero yang memiliki
	// tag `default` dari INSERT (Select pun tidak menolong), sehingga false akan
	// tertulis sebagai nilai default DB (true).
	BulkCreateNonMandatoryItems(items []model.InvoiceItem) error
	Update(item *model.InvoiceItem) error
	UpdatePaidAmount(id uint, paidAmount float64, status string) error
	// UpdateAmount mengubah nominal item tanpa menyentuh paid_amount, sehingga
	// riwayat pembayaran tetap utuh saat tagihan disesuaikan.
	UpdateAmount(id uint, amount float64) error
	Delete(id uint) error
	DeleteByInvoiceID(invoiceID uint) error
	HasPayments(id uint) (bool, error)
	DeleteUnpaidByInvoiceAndCategory(invoiceID uint, category string) (int64, error)
	WithTx(tx *gorm.DB) InvoiceItemRepository
}

type invoiceItemRepository struct {
	db *gorm.DB
}

func NewInvoiceItemRepository(db *gorm.DB) InvoiceItemRepository {
	return &invoiceItemRepository{db: db}
}

func (r *invoiceItemRepository) WithTx(tx *gorm.DB) InvoiceItemRepository {
	return &invoiceItemRepository{db: tx}
}

func (r *invoiceItemRepository) FindByInvoiceID(invoiceID uint) ([]model.InvoiceItem, error) {
	var items []model.InvoiceItem
	err := r.db.Where("invoice_id = ?", invoiceID).Order("category ASC, name ASC").Find(&items).Error
	return items, err
}

func (r *invoiceItemRepository) FindByID(id uint) (*model.InvoiceItem, error) {
	var item model.InvoiceItem
	err := r.db.First(&item, id).Error
	return &item, err
}

func (r *invoiceItemRepository) FindUnpaidByInvoiceID(invoiceID uint) ([]model.InvoiceItem, error) {
	var items []model.InvoiceItem
	err := r.db.Where("invoice_id = ? AND status != ?", invoiceID, "paid").Find(&items).Error
	return items, err
}

func (r *invoiceItemRepository) FindByInvoiceAndCategory(invoiceID uint, category string) (*model.InvoiceItem, error) {
	var item model.InvoiceItem
	err := r.db.Where("invoice_id = ? AND category = ?", invoiceID, category).First(&item).Error
	return &item, err
}

func (r *invoiceItemRepository) ExistsByNameAndCategory(invoiceID uint, name, category string) (bool, error) {
	var count int64
	err := r.db.Model(&model.InvoiceItem{}).
		Where("invoice_id = ? AND name = ? AND category = ?", invoiceID, name, category).
		Count(&count).Error
	return count > 0, err
}

func (r *invoiceItemRepository) Create(item *model.InvoiceItem) error {
	return r.db.Create(item).Error
}

func (r *invoiceItemRepository) BulkCreate(items []model.InvoiceItem) error {
	if len(items) == 0 {
		return nil
	}
	return r.db.Create(&items).Error
}

func (r *invoiceItemRepository) BulkCreateNonMandatoryItems(items []model.InvoiceItem) error {
	if len(items) == 0 {
		return nil
	}
	if err := r.db.Create(&items).Error; err != nil {
		return err
	}

	ids := make([]uint, 0, len(items))
	for _, it := range items {
		ids = append(ids, it.ID)
	}
	return r.db.Model(&model.InvoiceItem{}).
		Where("id IN ?", ids).
		Update("is_mandatory", false).Error
}

func (r *invoiceItemRepository) Update(item *model.InvoiceItem) error {
	return r.db.Save(item).Error
}

func (r *invoiceItemRepository) UpdatePaidAmount(id uint, paidAmount float64, status string) error {
	result := r.db.Model(&model.InvoiceItem{}).Where("id = ?", id).Updates(map[string]interface{}{
		"paid_amount": paidAmount,
		"status":      status,
	})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

func (r *invoiceItemRepository) UpdateAmount(id uint, amount float64) error {
	result := r.db.Model(&model.InvoiceItem{}).Where("id = ?", id).Update("amount", amount)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}
	return nil
}

func (r *invoiceItemRepository) Delete(id uint) error {
	return r.db.Delete(&model.InvoiceItem{}, id).Error
}

func (r *invoiceItemRepository) DeleteByInvoiceID(invoiceID uint) error {
	return r.db.Where("invoice_id = ?", invoiceID).Delete(&model.InvoiceItem{}).Error
}

func (r *invoiceItemRepository) DeleteUnpaidByInvoiceAndCategory(invoiceID uint, category string) (int64, error) {
	result := r.db.Where("invoice_id = ? AND category = ? AND paid_amount = 0", invoiceID, category).Delete(&model.InvoiceItem{})
	return result.RowsAffected, result.Error
}

func (r *invoiceItemRepository) HasPayments(id uint) (bool, error) {
	var count int64
	err := r.db.Model(&model.PaymentItem{}).Where("invoice_item_id = ?", id).Count(&count).Error
	return count > 0, err
}
