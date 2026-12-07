import { getV1Invoices } from "#/api/endpoints/invoices/invoices";
import type { DtoInvoiceListResponse } from "#/api/model/dtoInvoiceListResponse";
import type { GetV1InvoicesParams } from "#/api/model/getV1InvoicesParams";

/** Batas `limit` yang diterima backend. */
const PAGE_LIMIT = 1000;

export type AllInvoicesFilter = Omit<GetV1InvoicesParams, "page" | "limit"> & {
	/** Filter pencarian nama/NIS — didukung API walau belum ada di tipe Orval. */
	search?: string;
};

/**
 * Ambil SELURUH invoice yang cocok dengan filter, bukan hanya satu halaman.
 *
 * `GET /v1/invoices` membatasi `limit` maksimal 1000, sehingga untuk cetak
 * massal kita perlu memutar halaman sampai habis. Dipakai oleh tombol
 * "Cetak Tagihan Massal" agar semua siswa dengan tagihan ikut tercetak.
 */
export async function fetchAllInvoices(
	filter: AllInvoicesFilter,
	options: { signal?: AbortSignal } = {},
): Promise<DtoInvoiceListResponse[]> {
	const all: DtoInvoiceListResponse[] = [];
	let page = 1;

	while (true) {
		const response = await getV1Invoices(
			{ ...filter, page, limit: PAGE_LIMIT },
			{ signal: options.signal },
		);

		if (response.status !== 200) {
			throw new Error(
				response.data?.message || "Gagal mengambil daftar tagihan.",
			);
		}

		const rows = response.data.data ?? [];
		all.push(...rows);

		const total = response.data.meta?.total;
		// Halaman terakhir: data kurang dari limit, atau sudah mencapai total.
		if (rows.length < PAGE_LIMIT) break;
		if (typeof total === "number" && all.length >= total) break;

		page += 1;
	}

	return all;
}

/**
 * Ambil SELURUH invoice yang BELUM LUNAS (status `unpaid` + `partial`).
 *
 * `GET /v1/invoices` memperlakukan parameter `status` sebagai exact match,
 * sehingga `status=unpaid` saja akan MELEWATKAN tagihan yang sudah dibayar
 * sebagian (`partial`) — mis. Biaya Awal yang dibayar DP. Untuk cetak massal
 * kita butuh semua yang masih punya sisa, jadi kedua status digabung.
 */
export async function fetchOutstandingInvoices(
	filter: AllInvoicesFilter,
	options: { signal?: AbortSignal } = {},
): Promise<DtoInvoiceListResponse[]> {
	const [unpaid, partial] = await Promise.all([
		fetchAllInvoices({ ...filter, status: "unpaid" }, options),
		fetchAllInvoices({ ...filter, status: "partial" }, options),
	]);

	// Gabungkan & buang duplikat / yang ternyata sudah lunas (defensif).
	const seen = new Set<number>();
	const merged: DtoInvoiceListResponse[] = [];
	for (const invoice of [...unpaid, ...partial]) {
		if (invoice.status === "paid") continue;
		if (invoice.id != null) {
			if (seen.has(invoice.id)) continue;
			seen.add(invoice.id);
		}
		merged.push(invoice);
	}
	return merged;
}
