import type { DtoInvoiceListResponse } from "#/api/model/dtoInvoiceListResponse";
import { formatCurrency, formatMonthYear } from "#/utils/format";
import {
	type BulkPrintPage,
	escapePrintText,
	openBulkPrintWindow,
} from "#/utils/print";
import type { StudentBillGroup } from "./bulk-tagihan";
import { invoiceTypeLabel } from "./invoice-labels";

function statusLabel(status?: string): string {
	if (status === "paid") return "Lunas";
	if (status === "partial") return "Sebagian Dibayar";
	return "Belum Lunas";
}

function genderLabel(gender?: string): string {
	if (gender === "L") return "Laki-laki";
	if (gender === "P") return "Perempuan";
	return "-";
}

function rombelLabel(group: StudentBillGroup): string {
	if (!group.className) return "Tanpa Rombel";
	return `${group.className}${group.classLevel ? ` (${group.classLevel})` : ""}`;
}

/** Baris tabel tagihan untuk satu siswa. */
function invoiceRows(invoices: DtoInvoiceListResponse[]): string {
	return invoices
		.map((invoice, idx) => {
			const total = Number(invoice.total_amount) || 0;
			const paid = Number(invoice.paid_amount) || 0;
			const sisa = Math.max(0, total - paid);
			const periode =
				invoice.month && invoice.year
					? formatMonthYear(invoice.month, invoice.year)
					: invoice.academic_year?.name || "-";
			return `
				<tr>
					<td>${idx + 1}</td>
					<td>${escapePrintText(invoice.academic_year?.name || "-")}</td>
					<td>${escapePrintText(invoiceTypeLabel(invoice.type))}</td>
					<td>${escapePrintText(periode)}</td>
					<td>${statusLabel(invoice.status)}</td>
					<td class="text-right">${formatCurrency(total)}</td>
					<td class="text-right">${formatCurrency(paid)}</td>
					<td class="text-right">${formatCurrency(sisa)}</td>
				</tr>`;
		})
		.join("");
}

/** Satu halaman cetak untuk satu siswa. */
function buildStudentPage(group: StudentBillGroup): string {
	const rows = invoiceRows(group.invoices);

	return `
	<table class="mb-4">
		<thead>
			<tr>
				<th>Nama Siswa</th>
				<th>Jenis Kelamin</th>
				<th>Rombel</th>
			</tr>
		</thead>
		<tbody>
			<tr>
				<td><strong>${escapePrintText(group.studentName)}</strong></td>
				<td>${genderLabel(group.gender)}</td>
				<td>${escapePrintText(rombelLabel(group))}</td>
			</tr>
		</tbody>
	</table>

	<table class="mb-4">
		<thead>
			<tr>
				<th>Total Tagihan</th>
				<th>Sudah Dibayar</th>
				<th>Sisa Tunggakan</th>
			</tr>
		</thead>
		<tbody>
			<tr>
				<td class="text-lg font-bold">${formatCurrency(group.totalAmount)}</td>
				<td class="text-lg font-bold">${formatCurrency(group.paidAmount)}</td>
				<td class="text-lg font-bold text-amber">${formatCurrency(group.remainingAmount)}</td>
			</tr>
		</tbody>
	</table>

	<h3 class="text-sm font-bold uppercase letter-spacing mb-2">Daftar Tagihan</h3>
	<table>
		<thead>
			<tr>
				<th>No</th>
				<th>Tahun Ajaran</th>
				<th>Jenis</th>
				<th>Periode</th>
				<th>Status</th>
				<th class="text-right">Nominal</th>
				<th class="text-right">Dibayar</th>
				<th class="text-right">Sisa</th>
			</tr>
		</thead>
		<tbody>
			${rows}
		</tbody>
		<tfoot>
			<tr class="border-t-foot">
				<td colspan="5" class="text-right">Total</td>
				<td class="text-right">${formatCurrency(group.totalAmount)}</td>
				<td class="text-right">${formatCurrency(group.paidAmount)}</td>
				<td class="text-right">${formatCurrency(group.remainingAmount)}</td>
			</tr>
		</tfoot>
	</table>`;
}

export interface BulkTagihanPrintOptions {
	academicYearName?: string;
}

/** Bentuk daftar halaman cetak (satu per siswa). */
export function buildBulkTagihanPages(
	groups: StudentBillGroup[],
): BulkPrintPage[] {
	return groups.map((group) => ({ html: buildStudentPage(group) }));
}

/**
 * Buka jendela cetak massal: satu halaman per siswa yang memiliki tagihan.
 * Header sekolah dan blok tanda tangan diulang di setiap halaman agar tiap
 * lembar dapat dipisah dan dibagikan ke orang tua.
 */
export function printStudentBills(
	groups: StudentBillGroup[],
	options: BulkTagihanPrintOptions = {},
): void {
	const pages = buildBulkTagihanPages(groups);
	openBulkPrintWindow(pages, {
		title: options.academicYearName
			? `Tagihan Siswa — TA ${options.academicYearName}`
			: "Tagihan Siswa",
		subtitle: options.academicYearName
			? `Tahun Ajaran Aktif ${options.academicYearName} (termasuk tunggakan tahun ajaran lain)`
			: "Semua tagihan belum lunas",
		orientation: "portrait",
		pageSize: "A4",
	});
}
