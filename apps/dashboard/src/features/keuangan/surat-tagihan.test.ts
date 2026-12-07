import { describe, expect, it } from "vitest";
import { buildSuratClosingHtml, buildSuratOpeningHtml } from "./surat-tagihan";

const tanggal = new Date(2026, 11, 7); // 7 Desember 2026

describe("buildSuratOpeningHtml", () => {
	it("menampilkan tempat/tanggal, alamat, dan detail siswa", () => {
		const html = buildSuratOpeningHtml({
			studentName: "Aisyah",
			rombel: "A1 (TK A)",
			jenisTagihan: "SPP",
			hasOutstanding: true,
			date: tanggal,
		});

		expect(html).toContain("Mojokerto, 7 Desember 2026");
		expect(html).toContain("Yth. Bapak/Ibu");
		expect(html).toContain("Ananda Aisyah");
		expect(html).toContain("Rombel: A1 (TK A)");
		expect(html).toContain("Jenis Tagihan: SPP");
	});

	it("menyertakan salam pembuka saat ada tunggakan", () => {
		const html = buildSuratOpeningHtml({
			studentName: "Aisyah",
			hasOutstanding: true,
			date: tanggal,
		});

		expect(html).toContain("Assalamualaikum Wr, Wb");
		expect(html).toContain("masih belum melunasi");
		expect(html).toContain("ananda Aisyah");
	});

	it("mengganti salam dengan pesan singkat saat tidak ada tunggakan", () => {
		const html = buildSuratOpeningHtml({
			studentName: "Aisyah",
			hasOutstanding: false,
			date: tanggal,
		});

		expect(html).toContain("Tidak ada tunggakan");
		expect(html).not.toContain("Assalamualaikum");
	});

	it("meng-escape nama siswa agar aman disisipkan ke HTML", () => {
		const html = buildSuratOpeningHtml({
			studentName: "<b>Aisyah</b>",
			hasOutstanding: true,
			date: tanggal,
		});

		expect(html).toContain("&lt;b&gt;Aisyah&lt;/b&gt;");
		expect(html).not.toContain("<b>Aisyah</b>");
	});
});

describe("buildSuratClosingHtml", () => {
	it("memuat paragraf penutup dan salam penutup", () => {
		const html = buildSuratClosingHtml();

		expect(html).toContain("segera menghubungi bagian administrasi");
		expect(html).toContain("Wassalamualaikum Wr, Wb");
	});
});
