package handler

import (
	"api/dto"
	"api/service"
	"api/utility"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/labstack/echo/v4"
)

type InvoiceHandler struct {
	service    service.InvoiceService
	invoiceGen service.InvoiceGenerateService
}

func NewInvoiceHandler(service service.InvoiceService, invoiceGen service.InvoiceGenerateService) *InvoiceHandler {
	return &InvoiceHandler{service: service, invoiceGen: invoiceGen}
}

// List godoc
// @Summary      List invoices
// @Description  Get a paginated list of invoices with various filters
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        page              query   int     false  "Page number"  default(1)
// @Param        limit             query   int     false  "Items per page"  default(20)
// @Param        student_id        query   int     false  "Filter by student ID"
// @Param        academic_year_id  query   int     false  "Filter by academic year ID"
// @Param        month             query   int     false  "Filter by month (1-12)"
// @Param        year              query   int     false  "Filter by year"
// @Param        class_group_id    query   int     false  "Filter by class group ID"
// @Param        type              query   string  false  "Filter by type"
// @Param        status            query   string  false  "Filter status: unpaid (semua belum lunas termasuk partial), partial, paid"
// @Success      200               {object}  dto.PaginatedResponse{data=[]dto.InvoiceListResponse}
// @Failure      401               {object}  dto.ErrorResponse
// @Failure      403               {object}  dto.ErrorResponse
// @Failure      500               {object}  dto.ErrorResponse
// @Router       /v1/invoices [get]
func (h *InvoiceHandler) List(c echo.Context) error {
	page, limit := utility.ParsePagination(c)
	studentID, _ := strconv.Atoi(c.QueryParam("student_id"))
	academicYearID, _ := strconv.Atoi(c.QueryParam("academic_year_id"))
	month, _ := strconv.Atoi(c.QueryParam("month"))
	year, _ := strconv.Atoi(c.QueryParam("year"))
	classGroupID, _ := strconv.Atoi(c.QueryParam("class_group_id"))

	params := dto.InvoiceQueryParams{
		StudentID:      uint(studentID),
		AcademicYearID: uint(academicYearID),
		Type:           c.QueryParam("type"),
		Status:         c.QueryParam("status"),
		Month:          uint(month),
		Year:           uint(year),
		ClassGroupID:   uint(classGroupID),
		Search:         c.QueryParam("search"),
		Page:           page,
		Limit:          limit,
	}

	invoices, meta, err := h.service.GetAll(params)
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.PaginatedResponse{
		Message: "Berhasil mengambil daftar tagihan",
		Data:    invoices,
		Meta:    *meta,
	})
}

// Get godoc
// @Summary      Get invoice details
// @Description  Get detailed information of a specific invoice
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id   path      int  true  "Invoice ID"
// @Success      200  {object}  dto.SuccessResponse{data=dto.InvoiceDetailResponse}
// @Failure      400  {object}  dto.ErrorResponse
// @Failure      401  {object}  dto.ErrorResponse
// @Failure      403  {object}  dto.ErrorResponse
// @Failure      404  {object}  dto.ErrorResponse
// @Failure      500  {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id} [get]
func (h *InvoiceHandler) Get(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID tidak valid",
		})
	}

	invoice, err := h.service.GetByID(uint(id))
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Berhasil mengambil detail tagihan",
		Data:    invoice,
	})
}

// GetByStudent godoc
// @Summary      Get invoices by student
// @Description  Get a list of invoices for a specific student
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id                path   int     true   "Student ID"
// @Param        academic_year_id  query  int     false  "Filter by academic year ID"
// @Param        type              query  string  false  "Filter by type"
// @Param        status            query  string  false  "Filter status: unpaid (semua belum lunas termasuk partial), partial, paid"
// @Param        show_all          query  bool    false  "Show all monthly invoices including future months"
// @Success      200               {object}  dto.SuccessResponse{data=[]dto.InvoiceListResponse}
// @Failure      400               {object}  dto.ErrorResponse
// @Failure      401               {object}  dto.ErrorResponse
// @Failure      403               {object}  dto.ErrorResponse
// @Failure      500               {object}  dto.ErrorResponse
// @Router       /v1/students/{id}/invoices [get]
func (h *InvoiceHandler) GetByStudent(c echo.Context) error {
	studentID, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID siswa tidak valid",
		})
	}

	academicYearID, _ := strconv.Atoi(c.QueryParam("academic_year_id"))
	showAll := c.QueryParam("show_all") == "true"

	invoices, err := h.service.GetByStudentID(
		uint(studentID),
		c.QueryParam("type"),
		c.QueryParam("status"),
		uint(academicYearID),
		showAll,
	)
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Berhasil mengambil tagihan siswa",
		Data:    invoices,
	})
}

// Create godoc
// @Summary      Create manual invoice
// @Description  Membuat tagihan manual. type "arrears" = tunggakan historis (tepat 1 item, nominal total saja, notes wajib); type "manual" = tagihan rinci dengan N item. Total dihitung server dari item — jangan kirim total dari client.
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        request  body      dto.CreateInvoiceRequest  true  "Data tagihan"
// @Success      201      {object}  dto.SuccessResponse{data=dto.InvoiceDetailResponse}
// @Failure      400      {object}  dto.ErrorResponse
// @Failure      401      {object}  dto.ErrorResponse
// @Failure      403      {object}  dto.ErrorResponse
// @Failure      404      {object}  dto.ErrorResponse
// @Failure      422      {object}  dto.ErrorResponse
// @Failure      500      {object}  dto.ErrorResponse
// @Router       /v1/invoices [post]
func (h *InvoiceHandler) Create(c echo.Context) error {
	var req dto.CreateInvoiceRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: err.Error(),
		})
	}
	if err := c.Validate(req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "VALIDATION_ERROR",
			Message: err.Error(),
		})
	}

	invoice, err := h.service.CreateManual(req)
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusCreated, dto.SuccessResponse{
		Message: "Tagihan berhasil dibuat",
		Data:    invoice,
	})
}

// Update godoc
// @Summary      Update invoice metadata
// @Description  Mengubah notes dan due_date saja. Item, total_amount, paid_amount, dan status tidak tersentuh. due_date kosong menghapus jatuh tempo. Untuk type arrears, notes wajib diisi.
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id       path      int                       true  "Invoice ID"
// @Param        request  body      dto.UpdateInvoiceRequest  true  "Data yang diubah"
// @Success      200      {object}  dto.SuccessResponse{data=dto.InvoiceDetailResponse}
// @Failure      400      {object}  dto.ErrorResponse
// @Failure      401      {object}  dto.ErrorResponse
// @Failure      403      {object}  dto.ErrorResponse
// @Failure      404      {object}  dto.ErrorResponse
// @Failure      422      {object}  dto.ErrorResponse
// @Failure      500      {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id} [put]
func (h *InvoiceHandler) Update(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID tidak valid",
		})
	}

	var req dto.UpdateInvoiceRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: err.Error(),
		})
	}
	if err := c.Validate(req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "VALIDATION_ERROR",
			Message: err.Error(),
		})
	}

	invoice, err := h.service.Update(uint(id), req)
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Tagihan berhasil diperbarui",
		Data:    invoice,
	})
}

// Delete godoc
// @Summary      Delete manual invoice
// @Description  Soft delete tagihan manual (type arrears/manual) yang belum memiliki pembayaran. Tagihan hasil generate, atau yang sudah memiliki pembayaran, ditolak dengan 409.
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id     path      int  true  "Invoice ID"
// @Success      200    {object}  dto.SuccessResponse
// @Failure      400    {object}  dto.ErrorResponse
// @Failure      401    {object}  dto.ErrorResponse
// @Failure      403    {object}  dto.ErrorResponse
// @Failure      404    {object}  dto.ErrorResponse
// @Failure      409    {object}  dto.ErrorResponse
// @Failure      500    {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id} [delete]
func (h *InvoiceHandler) Delete(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID tidak valid",
		})
	}

	if err := h.service.Delete(uint(id)); err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Tagihan berhasil dihapus",
	})
}

// AddItem godoc
// @Summary      Add item to invoice
// @Description  Add a new item to an existing invoice
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id       path      int                        true  "Invoice ID"
// @Param        request  body      dto.AddInvoiceItemRequest  true  "Item data"
// @Success      201      {object}  dto.SuccessResponse{data=dto.InvoiceItemResponse}
// @Failure      400      {object}  dto.ErrorResponse
// @Failure      401      {object}  dto.ErrorResponse
// @Failure      403      {object}  dto.ErrorResponse
// @Failure      404      {object}  dto.ErrorResponse
// @Failure      500      {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id}/items [post]
func (h *InvoiceHandler) AddItem(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID tidak valid",
		})
	}

	var req dto.AddInvoiceItemRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: err.Error(),
		})
	}
	if err := c.Validate(req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "VALIDATION_ERROR",
			Message: err.Error(),
		})
	}

	item, err := h.service.AddItem(uint(id), req)
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusCreated, dto.SuccessResponse{
		Message: "Berhasil menambahkan item tagihan",
		Data:    item,
	})
}

// UpdateItem godoc
// @Summary      Update invoice item
// @Description  Update details of a specific invoice item
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id       path      int                           true  "Invoice ID"
// @Param        item_id  path      int                           true  "Item ID"
// @Param        request  body      dto.UpdateInvoiceItemRequest  true  "Updated item data"
// @Success      200      {object}  dto.SuccessResponse{data=dto.InvoiceItemResponse}
// @Failure      400      {object}  dto.ErrorResponse
// @Failure      401      {object}  dto.ErrorResponse
// @Failure      403      {object}  dto.ErrorResponse
// @Failure      404      {object}  dto.ErrorResponse
// @Failure      422      {object}  dto.ErrorResponse
// @Failure      500      {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id}/items/{item_id} [put]
func (h *InvoiceHandler) UpdateItem(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID invoice tidak valid",
		})
	}
	itemID, err := strconv.Atoi(c.Param("item_id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID item tidak valid",
		})
	}

	var req dto.UpdateInvoiceItemRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: err.Error(),
		})
	}
	if err := c.Validate(req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "VALIDATION_ERROR",
			Message: err.Error(),
		})
	}

	item, err := h.service.UpdateItem(uint(id), uint(itemID), req)
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		if err.Error() == "Item sudah sebagian dibayar, tidak bisa diubah" {
			status = http.StatusUnprocessableEntity
			code = "UNPROCESSABLE_ENTITY"
		}
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Berhasil memperbarui item tagihan",
		Data:    item,
	})
}

// UpdateItemQuantity godoc
// @Summary      Update invoice item quantity
// @Description  Update the quantity (number of days/Mondays) of a specific invoice item. Only applicable to items with per_day or per_monday unit pricing.
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id       path      int                                    true  "Invoice ID"
// @Param        item_id  path      int                                    true  "Item ID"
// @Param        request  body      dto.UpdateInvoiceItemQuantityRequest   true  "New quantity"
// @Success      200      {object}  dto.SuccessResponse{data=dto.InvoiceItemResponse}
// @Failure      400      {object}  dto.ErrorResponse
// @Failure      401      {object}  dto.ErrorResponse
// @Failure      403      {object}  dto.ErrorResponse
// @Failure      404      {object}  dto.ErrorResponse
// @Failure      422      {object}  dto.ErrorResponse
// @Failure      500      {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id}/items/{item_id}/quantity [put]
func (h *InvoiceHandler) UpdateItemQuantity(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID invoice tidak valid",
		})
	}
	itemID, err := strconv.Atoi(c.Param("item_id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID item tidak valid",
		})
	}

	var req dto.UpdateInvoiceItemQuantityRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: err.Error(),
		})
	}
	if err := c.Validate(req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "VALIDATION_ERROR",
			Message: err.Error(),
		})
	}

	item, err := h.service.UpdateItemQuantity(uint(id), uint(itemID), req)
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		errMsg := err.Error()
		if errMsg == "Item ini bukan item berbasis kuantitas (per hari/per Senin)" ||
			errMsg == "Item sudah lunas, tidak bisa diubah" ||
			errMsg == "Nominal baru tidak boleh kurang dari jumlah yang sudah dibayar" ||
			errMsg == "Jumlah 0 hanya berlaku untuk item fasilitas" ||
			errMsg == "Item fasilitas bulan ini sudah ada pembayaran — jumlah hari tidak bisa diubah" ||
			errMsg == "Mekanisme skip tagihan fasilitas belum tersedia" ||
			errMsg == "Jumlah 0 hanya berlaku untuk item fasilitas pada invoice bulanan" ||
			errMsg == "Item fasilitas legacy tidak memiliki relasi fasilitas" {
			status = http.StatusUnprocessableEntity
			code = "UNPROCESSABLE_ENTITY"
		}
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Berhasil memperbarui jumlah hari/Senin item tagihan",
		Data:    item,
	})
}

// DeleteItem godoc
// @Summary      Delete invoice item
// @Description  Delete an item from an invoice
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id       path      int  true  "Invoice ID"
// @Param        item_id  path      int  true  "Item ID"
// @Success      200      {object}  dto.SuccessResponse
// @Failure      400      {object}  dto.ErrorResponse
// @Failure      401      {object}  dto.ErrorResponse
// @Failure      403      {object}  dto.ErrorResponse
// @Failure      404      {object}  dto.ErrorResponse
// @Failure      422      {object}  dto.ErrorResponse
// @Failure      500      {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id}/items/{item_id} [delete]
func (h *InvoiceHandler) DeleteItem(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID invoice tidak valid",
		})
	}
	itemID, err := strconv.Atoi(c.Param("item_id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID item tidak valid",
		})
	}

	if err := h.service.DeleteItem(uint(id), uint(itemID)); err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		errMsg := err.Error()
		if errMsg == "Tidak bisa menghapus item mandatory" || errMsg == "Tidak bisa menghapus item yang sudah dibayar" || errMsg == "Tidak bisa menghapus item yang sudah memiliki riwayat pembayaran" {
			status = http.StatusUnprocessableEntity
			code = "UNPROCESSABLE_ENTITY"
		}
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Berhasil menghapus item tagihan",
	})
}

// GetInstallments godoc
// @Summary      Get invoice installments
// @Description  Get a list of installments for an invoice
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id   path      int  true  "Invoice ID"
// @Success      200  {object}  dto.SuccessResponse{data=[]dto.InstallmentResponse}
// @Failure      400  {object}  dto.ErrorResponse
// @Failure      401  {object}  dto.ErrorResponse
// @Failure      403  {object}  dto.ErrorResponse
// @Failure      404  {object}  dto.ErrorResponse
// @Failure      500  {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id}/installments [get]
func (h *InvoiceHandler) GetInstallments(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID tidak valid",
		})
	}

	installments, err := h.service.GetInstallments(uint(id))
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Berhasil mengambil jadwal cicilan",
		Data:    installments,
	})
}

// CreateInstallments godoc
// @Summary      Create invoice installments
// @Description  Create a schedule of installments for an invoice
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id       path      int                                     true  "Invoice ID"
// @Param        request  body      dto.CreateInstallmentScheduleRequest    true  "Installment schedule data"
// @Success      201      {object}  dto.SuccessResponse{data=[]dto.InstallmentResponse}
// @Failure      400      {object}  dto.ErrorResponse
// @Failure      401      {object}  dto.ErrorResponse
// @Failure      403      {object}  dto.ErrorResponse
// @Failure      404      {object}  dto.ErrorResponse
// @Failure      422      {object}  dto.ErrorResponse
// @Failure      500      {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id}/installments [post]
func (h *InvoiceHandler) CreateInstallments(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID tidak valid",
		})
	}

	var req dto.CreateInstallmentScheduleRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: err.Error(),
		})
	}
	if err := c.Validate(req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "VALIDATION_ERROR",
			Message: err.Error(),
		})
	}

	installments, err := h.service.CreateInstallmentSchedule(uint(id), req)
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		if err.Error() == "Jadwal cicilan hanya tersedia untuk invoice bertipe registration" {
			status = http.StatusUnprocessableEntity
			code = "UNPROCESSABLE_ENTITY"
		}
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusCreated, dto.SuccessResponse{
		Message: "Berhasil membuat jadwal cicilan",
		Data:    installments,
	})
}

// UpdateInstallment godoc
// @Summary      Update invoice installment
// @Description  Update details of a specific installment
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id       path      int                           true  "Invoice ID"
// @Param        inst_id  path      int                           true  "Installment ID"
// @Param        request  body      dto.UpdateInstallmentRequest  true  "Updated installment data"
// @Success      200      {object}  dto.SuccessResponse{data=dto.InstallmentResponse}
// @Failure      400      {object}  dto.ErrorResponse
// @Failure      401      {object}  dto.ErrorResponse
// @Failure      403      {object}  dto.ErrorResponse
// @Failure      404      {object}  dto.ErrorResponse
// @Failure      500      {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id}/installments/{inst_id} [put]
func (h *InvoiceHandler) UpdateInstallment(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID invoice tidak valid",
		})
	}
	instID, err := strconv.Atoi(c.Param("inst_id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID cicilan tidak valid",
		})
	}

	var req dto.UpdateInstallmentRequest
	if err := c.Bind(&req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: err.Error(),
		})
	}
	if err := c.Validate(req); err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "VALIDATION_ERROR",
			Message: err.Error(),
		})
	}

	inst, err := h.service.UpdateInstallment(uint(id), uint(instID), req)
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Berhasil memperbarui cicilan",
		Data:    inst,
	})
}

// DeleteInstallment godoc
// @Summary      Delete invoice installment
// @Description  Delete a specific installment
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        id       path      int  true  "Invoice ID"
// @Param        inst_id  path      int  true  "Installment ID"
// @Success      200      {object}  dto.SuccessResponse
// @Failure      400      {object}  dto.ErrorResponse
// @Failure      401      {object}  dto.ErrorResponse
// @Failure      403      {object}  dto.ErrorResponse
// @Failure      404      {object}  dto.ErrorResponse
// @Failure      500      {object}  dto.ErrorResponse
// @Router       /v1/invoices/{id}/installments/{inst_id} [delete]
func (h *InvoiceHandler) DeleteInstallment(c echo.Context) error {
	id, err := strconv.Atoi(c.Param("id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID invoice tidak valid",
		})
	}
	instID, err := strconv.Atoi(c.Param("inst_id"))
	if err != nil {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status:  http.StatusBadRequest,
			Code:    "BAD_REQUEST",
			Message: "ID cicilan tidak valid",
		})
	}

	if err := h.service.DeleteInstallment(uint(id), uint(instID)); err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Berhasil menghapus cicilan",
	})
}

// Batch godoc
// @Summary      Get multiple invoices by IDs
// @Description  Get invoice details for multiple IDs at once (for payment page)
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Param        ids  query  string  true  "Comma-separated invoice IDs (e.g. 1,2,3)"
// @Success      200  {object}  dto.SuccessResponse{data=[]dto.InvoiceDetailResponse}
// @Failure      400  {object}  dto.ErrorResponse
// @Failure      401  {object}  dto.ErrorResponse
// @Failure      403  {object}  dto.ErrorResponse
// @Router       /v1/invoices/batch [get]
func (h *InvoiceHandler) Batch(c echo.Context) error {
	idsStr := c.QueryParam("ids")
	if idsStr == "" {
		return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
			Status: http.StatusBadRequest, Code: "BAD_REQUEST", Message: "Parameter ids wajib diisi (comma-separated)",
		})
	}

	parts := strings.Split(idsStr, ",")
	ids := make([]uint, 0, len(parts))
	for _, p := range parts {
		id, err := strconv.Atoi(strings.TrimSpace(p))
		if err != nil {
			return c.JSON(http.StatusBadRequest, dto.ErrorResponse{
				Status: http.StatusBadRequest, Code: "BAD_REQUEST",
				Message: fmt.Sprintf("ID tidak valid: '%s'", p),
			})
		}
		ids = append(ids, uint(id))
	}

	invoices, err := h.service.GetBatch(ids)
	if err != nil {
		return c.JSON(http.StatusInternalServerError, dto.ErrorResponse{
			Status: http.StatusInternalServerError, Code: "INTERNAL_ERROR",
			Message: fmt.Sprintf("Gagal mengambil invoice: %v", err),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Berhasil mengambil invoice",
		Data:    invoices,
	})
}

// SyncSavingsMandatoryInvoices godoc
// @Summary      Sync mandatory savings to monthly invoices
// @Description  Add missing savings_mandatory (tabungan wajib) items to existing monthly invoices for berlian and mutiara students
// @Tags         invoices
// @Accept       json
// @Produce      json
// @Security     ApiKeyAuth
// @Success      200  {object}  dto.SuccessResponse{data=dto.SavingsMandatorySyncResult}
// @Failure      401  {object}  dto.ErrorResponse
// @Failure      403  {object}  dto.ErrorResponse
// @Failure      500  {object}  dto.ErrorResponse
// @Router       /v1/invoices/sync-savings-mandatory [post]
func (h *InvoiceHandler) SyncSavingsMandatoryInvoices(c echo.Context) error {
	if h.invoiceGen == nil {
		return c.JSON(http.StatusInternalServerError, dto.ErrorResponse{
			Status:  http.StatusInternalServerError,
			Code:    "INTERNAL_ERROR",
			Message: "Invoice generate service tidak tersedia",
		})
	}

	result, err := h.invoiceGen.SyncSavingsMandatoryToMonthlyInvoices()
	if err != nil {
		status, code := utility.GetErrorStatusAndCode(err)
		return c.JSON(status, dto.ErrorResponse{
			Status:  status,
			Code:    code,
			Message: err.Error(),
		})
	}

	return c.JSON(http.StatusOK, dto.SuccessResponse{
		Message: "Sinkronisasi item tabungan wajib selesai",
		Data:    result,
	})
}
