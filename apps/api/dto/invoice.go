package dto

// Query
type InvoiceQueryParams struct {
	StudentID      uint
	AcademicYearID uint
	Type           string
	Status         string
	Month          uint
	Year           uint
	ClassGroupID   uint
	Search         string
	Page           int
	Limit          int
}

// Response — List
type InvoiceListResponse struct {
	ID           uint                      `json:"id"`
	Student      StudentBriefResponse      `json:"student"`
	AcademicYear AcademicYearBriefResponse `json:"academic_year"`
	Type         string                    `json:"type"`
	Month        *uint                     `json:"month,omitempty"`
	Year         *uint                     `json:"year,omitempty"`
	Status       string                    `json:"status"`
	TotalAmount  float64                   `json:"total_amount"`
	PaidAmount   float64                   `json:"paid_amount"`
	DueDate      *string                   `json:"due_date"`
	CreatedAt    string                    `json:"created_at"`
}

// Response — Detail
type InvoiceDetailResponse struct {
	ID           uint                      `json:"id"`
	Student      StudentBriefResponse      `json:"student"`
	AcademicYear AcademicYearBriefResponse `json:"academic_year"`
	Type         string                    `json:"type"`
	Month        *uint                     `json:"month,omitempty"`
	Year         *uint                     `json:"year,omitempty"`
	Status       string                    `json:"status"`
	TotalAmount  float64                   `json:"total_amount"`
	PaidAmount   float64                   `json:"paid_amount"`
	DueDate      *string                   `json:"due_date"`
	Notes        *string                   `json:"notes"`
	Items        []InvoiceItemResponse     `json:"items"`
	Installments []InstallmentResponse     `json:"installments"`
	Payments     []InvoicePaymentBrief     `json:"payments"`
	CreatedAt    string                    `json:"created_at"`
}

type InvoicePaymentBrief struct {
	ID          uint              `json:"id"`
	PaymentDate string            `json:"payment_date"`
	Amount      float64           `json:"amount"`
	Source      string            `json:"source"`
	CreatedBy   UserBriefResponse `json:"created_by"`
}

// Response — Item
type InvoiceItemResponse struct {
	ID         uint    `json:"id"`
	Name       string  `json:"name"`
	Category   string  `json:"category"`
	Amount     float64 `json:"amount"`
	PaidAmount float64 `json:"paid_amount"`
	Status     string  `json:"status"`
	// Skipped true berarti operasi quantity=0 berhasil dan item fasilitas
	// dihapus dari invoice melalui billing exclusion.
	Skipped           bool     `json:"skipped,omitempty"`
	IsMandatory       bool     `json:"is_mandatory"`
	Quantity          *uint    `json:"quantity,omitempty"`
	UnitPrice         *float64 `json:"unit_price,omitempty"`
	IsKoperasi        bool     `json:"is_koperasi"`
	KoperasiProductID *uint    `json:"koperasi_product_id,omitempty"`
	KoperasiVariantID *uint    `json:"koperasi_variant_id,omitempty"`
	FacilityID        *uint    `json:"facility_id,omitempty"`
	// OffsetCategory hanya terisi untuk item dispensasi: kategori tagihan yang
	// didiskon (mis. "monthly_spp" atau "daycare"). Dipakai klien untuk
	// menentukan kapan potongan dispensasi boleh diterapkan.
	OffsetCategory string `json:"offset_category,omitempty"`
}

// Request — Add Item
type AddInvoiceItemRequest struct {
	Name     string `json:"name" validate:"required,max=100"`
	Category string `json:"category" validate:"required"`
	// Amount boleh negatif HANYA untuk kategori "adjustment" (baris penyesuaian).
	// Validasi tanda dilakukan di service karena bergantung pada kategori.
	Amount float64 `json:"amount" validate:"required"`
}

type UpdateInvoiceItemRequest struct {
	Name string `json:"name" validate:"required,max=100"`
	// Amount boleh negatif bila item yang diubah berkategori "adjustment".
	Amount            float64 `json:"amount" validate:"required"`
	KoperasiVariantID *uint   `json:"koperasi_variant_id,omitempty"`
}

// Request — Update Item Quantity (override hari efektif per item)
type UpdateInvoiceItemQuantityRequest struct {
	// Pointer agar field yang tidak dikirim (nil) berbeda dari quantity 0.
	Quantity *uint `json:"quantity" validate:"required,min=0,max=31"`
}

// Request — Create Invoice (tagihan manual / tunggakan historis)
type CreateInvoiceItemRequest struct {
	Name      string   `json:"name" validate:"required,max=100"`
	Category  string   `json:"category" validate:"required,max=30"`
	Amount    float64  `json:"amount"`
	Quantity  *uint    `json:"quantity"`
	UnitPrice *float64 `json:"unit_price"`
	Notes     string   `json:"notes"`
}

// CreateInvoiceRequest membuat tagihan manual.
//
//	type "arrears" = tunggakan historis (tepat 1 item, nominal total saja)
//	type "manual"  = tagihan rinci dengan N item
//
// Total TIDAK dikirim client — selalu dihitung server dari item.
//
// Month/Year = periode tagihan (bulan tagihan). Wajib untuk type "manual" dan
// harus jatuh di rentang tahun ajaran terpilih (ditegakkan di service). Untuk
// type "arrears" diabaikan dan disimpan NULL — tunggakan historis tanpa periode.
type CreateInvoiceRequest struct {
	StudentID      uint                       `json:"student_id" validate:"required"`
	AcademicYearID uint                       `json:"academic_year_id" validate:"required"`
	Type           string                     `json:"type" validate:"required,oneof=arrears manual"`
	Month          *uint                      `json:"month" validate:"omitempty,min=1,max=12"`
	Year           *uint                      `json:"year" validate:"omitempty"`
	DueDate        string                     `json:"due_date" validate:"omitempty,dateonly"`
	Notes          string                     `json:"notes"`
	Items          []CreateInvoiceItemRequest `json:"items" validate:"required,min=1,dive"`
}

// Request — Update Invoice. Hanya metadata yang dapat diubah; item, total_amount,
// paid_amount, dan status tidak tersentuh. DueDate kosong berarti menghapus jatuh tempo.
type UpdateInvoiceRequest struct {
	Notes   string `json:"notes"`
	DueDate string `json:"due_date" validate:"omitempty,dateonly"`
}

// Response — Installment
type InstallmentResponse struct {
	ID                uint    `json:"id"`
	InstallmentNumber uint    `json:"installment_number"`
	DueDate           string  `json:"due_date"`
	Amount            float64 `json:"amount"`
	Notes             *string `json:"notes"`
}

// Request — Installment Schedule
type CreateInstallmentScheduleRequest struct {
	Installments []InstallmentItem `json:"installments" validate:"required,min=1,dive"`
}

type InstallmentItem struct {
	InstallmentNumber uint    `json:"installment_number" validate:"required,min=1"`
	DueDate           string  `json:"due_date" validate:"required,dateonly"`
	Amount            float64 `json:"amount" validate:"required,min=1"`
	Notes             string  `json:"notes" validate:"omitempty"`
}

// Request — Update Installment
type UpdateInstallmentRequest struct {
	DueDate string  `json:"due_date" validate:"required,dateonly"`
	Amount  float64 `json:"amount" validate:"required,min=1"`
	Notes   string  `json:"notes" validate:"omitempty"`
}

// Internal — Generate Params
type GenerateInitialInvoiceParams struct {
	StudentID      uint
	AcademicYearID uint
	Level          string
	Gender         string
	CreatedBy      uint
}

type GenerateMonthlyInvoiceParams struct {
	StudentID          uint
	AcademicYearID     uint
	ClassGroupID       uint
	Level              string
	Gender             string
	Month              uint
	Year               uint
	ExtracurricularIDs []uint
	CreatedBy          uint
}

type GenerateRegistrationInvoiceParams struct {
	StudentID      uint
	AcademicYearID uint
	Level          string
	Gender         string
	CreatedBy      uint
}

type GenerateGraduationInvoiceParams struct {
	StudentID      uint
	AcademicYearID uint
	CreatedBy      uint
}

// DaycareSyncResult is the result of daycare invoice synchronization.
type DaycareSyncResult struct {
	TotalEnrollments int                `json:"total_enrollments"`
	TotalSynced      int                `json:"total_synced"`
	TotalSkipped     int                `json:"total_skipped"`
	Errors           []DaycareSyncError `json:"errors,omitempty"`
}

type DaycareSyncError struct {
	StudentID uint   `json:"student_id"`
	Message   string `json:"message"`
}

type ExtracurricularSyncResult struct {
	TotalEnrollments int                        `json:"total_enrollments"`
	TotalSynced      int                        `json:"total_synced"`
	TotalSkipped     int                        `json:"total_skipped"`
	Errors           []ExtracurricularSyncError `json:"errors,omitempty"`
}

// SavingsMandatorySyncResult is the result of savings mandatory item synchronization.
type SavingsMandatorySyncResult struct {
	TotalStudents int                         `json:"total_students"`
	TotalInvoices int                         `json:"total_invoices"`
	TotalSynced   int                         `json:"total_synced"`
	TotalSkipped  int                         `json:"total_skipped"`
	Errors        []SavingsMandatorySyncError `json:"errors,omitempty"`
}

type SavingsMandatorySyncError struct {
	StudentID uint   `json:"student_id"`
	InvoiceID uint   `json:"invoice_id,omitempty"`
	Message   string `json:"message"`
}

type ExtracurricularSyncError struct {
	StudentID         uint   `json:"student_id"`
	ExtracurricularID uint   `json:"extracurricular_id"`
	Message           string `json:"message"`
}
