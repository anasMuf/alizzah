import type { DtoInvoiceListResponse } from "#/api/model/dtoInvoiceListResponse";
import { invoiceRemaining } from "./outstanding-invoices";

/**
 * Pengelompokan tagihan per siswa untuk fitur "Cetak Tagihan Massal".
 *
 * Satu halaman cetak = satu siswa. Helper ini murni (tanpa DOM / network) agar
 * urutan halaman dan total per siswa dapat diuji terpisah dari logika cetak.
 */
export interface StudentBillGroup {
	studentId?: number;
	studentName: string;
	gender?: string;
	/** Nama rombel (kosong bila siswa belum punya rombel). */
	className: string;
	classLevel?: string;
	invoices: DtoInvoiceListResponse[];
	totalAmount: number;
	paidAmount: number;
	remainingAmount: number;
}

/** Kunci identitas siswa: prioritaskan id, fallback ke nama. */
function studentKey(invoice: DtoInvoiceListResponse): string | null {
	const student = invoice.student;
	if (!student) return null;
	if (student.id != null) return `id:${student.id}`;
	if (student.full_name) return `name:${student.full_name}`;
	return null;
}

/** Urutkan tagihan dalam satu siswa: tahun → bulan → id (periode kronologis). */
function compareInvoicePeriod(
	a: DtoInvoiceListResponse,
	b: DtoInvoiceListResponse,
): number {
	const aPeriod = (a.year ?? 0) * 100 + (a.month ?? 0);
	const bPeriod = (b.year ?? 0) * 100 + (b.month ?? 0);
	if (aPeriod !== bPeriod) return aPeriod - bPeriod;
	return (a.id ?? 0) - (b.id ?? 0);
}

/** Urutkan halaman: rombel lalu nama; siswa tanpa rombel diletakkan paling akhir. */
function compareGroups(a: StudentBillGroup, b: StudentBillGroup): number {
	// "\uffff" memastikan nama rombel kosong berada setelah rombel lain.
	const classA = a.className || "\uffff";
	const classB = b.className || "\uffff";
	const byClass = classA.localeCompare(classB, "id");
	if (byClass !== 0) return byClass;
	return a.studentName.localeCompare(b.studentName, "id");
}

/**
 * Kelompokkan daftar invoice (dari `GET /v1/invoices`) menjadi satu grup per
 * siswa, lengkap dengan subtotal. Invoice tanpa data siswa dilewati karena
 * tidak dapat dicetak per lembar siswa.
 */
export function groupInvoicesByStudent(
	invoices: DtoInvoiceListResponse[],
): StudentBillGroup[] {
	const map = new Map<string, StudentBillGroup>();

	for (const invoice of invoices) {
		const key = studentKey(invoice);
		if (!key) continue;

		let group = map.get(key);
		if (!group) {
			const student = invoice.student;
			const classGroup = student?.active_enrollment?.class_group;
			group = {
				studentId: student?.id,
				studentName: student?.full_name ?? "-",
				gender: student?.gender,
				className: classGroup?.name ?? "",
				classLevel: classGroup?.level,
				invoices: [],
				totalAmount: 0,
				paidAmount: 0,
				remainingAmount: 0,
			};
			map.set(key, group);
		}

		group.invoices.push(invoice);
		group.totalAmount += Number(invoice.total_amount) || 0;
		group.paidAmount += Number(invoice.paid_amount) || 0;
		group.remainingAmount += invoiceRemaining(invoice);
	}

	const groups = [...map.values()];
	for (const group of groups) group.invoices.sort(compareInvoicePeriod);
	groups.sort(compareGroups);
	return groups;
}
