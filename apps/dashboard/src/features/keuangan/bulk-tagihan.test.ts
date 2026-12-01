import { describe, expect, it } from "vitest";
import type { DtoInvoiceListResponse } from "#/api/model/dtoInvoiceListResponse";
import { groupInvoicesByStudent } from "./bulk-tagihan";

const invoice = (
	overrides: Partial<DtoInvoiceListResponse> = {},
): DtoInvoiceListResponse => ({
	id: 1,
	status: "unpaid",
	type: "monthly",
	month: 7,
	year: 2025,
	total_amount: 500_000,
	paid_amount: 0,
	academic_year: { id: 2, name: "2025/2026" },
	student: {
		id: 10,
		full_name: "Aisyah",
		gender: "P",
		active_enrollment: { class_group: { name: "A1", level: "TK A" } },
	},
	...overrides,
});

describe("groupInvoicesByStudent", () => {
	it("mengelompokkan invoice berdasarkan siswa dan menjumlahkan total", () => {
		const groups = groupInvoicesByStudent([
			invoice({ id: 1, total_amount: 500_000, paid_amount: 200_000 }),
			invoice({ id: 2, total_amount: 300_000, paid_amount: 0 }),
		]);

		expect(groups).toHaveLength(1);
		expect(groups[0].studentName).toBe("Aisyah");
		expect(groups[0].totalAmount).toBe(800_000);
		expect(groups[0].paidAmount).toBe(200_000);
		expect(groups[0].remainingAmount).toBe(600_000);
		expect(groups[0].invoices).toHaveLength(2);
	});

	it("memisahkan siswa berbeda dan membawa info rombel", () => {
		const groups = groupInvoicesByStudent([
			invoice({
				id: 1,
				student: {
					id: 10,
					full_name: "Aisyah",
					active_enrollment: { class_group: { name: "A1", level: "TK A" } },
				},
			}),
			invoice({
				id: 2,
				student: {
					id: 11,
					full_name: "Budi",
					active_enrollment: { class_group: { name: "B1", level: "TK B" } },
				},
			}),
		]);

		expect(groups.map((g) => g.studentName)).toEqual(["Aisyah", "Budi"]);
		expect(groups[0].className).toBe("A1");
		expect(groups[1].classLevel).toBe("TK B");
	});

	it("melewati invoice tanpa data siswa", () => {
		const groups = groupInvoicesByStudent([
			invoice({ id: 1 }),
			invoice({ id: 2, student: undefined }),
		]);

		expect(groups).toHaveLength(1);
		expect(groups[0].invoices.map((i) => i.id)).toEqual([1]);
	});

	it("mengurutkan tagihan dalam satu siswa secara kronologis", () => {
		const groups = groupInvoicesByStudent([
			invoice({ id: 3, year: 2025, month: 9 }),
			invoice({ id: 1, year: 2025, month: 7 }),
			invoice({ id: 2, year: 2025, month: 8 }),
		]);

		expect(groups[0].invoices.map((i) => i.id)).toEqual([1, 2, 3]);
	});

	it("mengurutkan halaman per rombel lalu nama, rombel kosong paling akhir", () => {
		const groups = groupInvoicesByStudent([
			invoice({
				id: 1,
				student: { id: 1, full_name: "Tanpa Rombel" },
			}),
			invoice({
				id: 2,
				student: {
					id: 2,
					full_name: "Zahra",
					active_enrollment: { class_group: { name: "B1" } },
				},
			}),
			invoice({
				id: 3,
				student: {
					id: 3,
					full_name: "Aisyah",
					active_enrollment: { class_group: { name: "A1" } },
				},
			}),
		]);

		expect(groups.map((g) => g.studentName)).toEqual([
			"Aisyah",
			"Zahra",
			"Tanpa Rombel",
		]);
	});

	it("sisa tidak pernah negatif saat dispensasi membuat total < dibayar", () => {
		const groups = groupInvoicesByStudent([
			invoice({ total_amount: 100_000, paid_amount: 150_000 }),
		]);

		expect(groups[0].remainingAmount).toBe(0);
	});

	it("mengembalikan daftar kosong untuk input kosong", () => {
		expect(groupInvoicesByStudent([])).toEqual([]);
	});
});
