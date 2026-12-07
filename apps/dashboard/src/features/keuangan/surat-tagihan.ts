import { escapePrintText } from "#/utils/print";

/**
 * Blok surat pemberitahuan tagihan (alamat tujuan, salam pembuka, penutup)
 * yang dipakai bersama oleh ketiga jalur cetak tagihan: detail invoice,
 * per-siswa, dan cetak massal. Membuatnya di satu tempat menjaga teks dan
 * tata letak tetap konsisten di semua dokumen.
 */

/** Tempat penerbitan surat. Sementara tetap seperti dokumen slip gaji. */
const TEMPAT = "Mojokerto";

/** "Mojokerto, 7 Desember 2026" dari tanggal cetak. */
function formatTanggalSurat(date: Date): string {
	const tanggal = date.toLocaleDateString("id-ID", {
		day: "numeric",
		month: "long",
		year: "numeric",
	});
	return `${TEMPAT}, ${tanggal}`;
}

export interface SuratAddressOptions {
	/** Nama siswa untuk "Ananda {nama}". */
	studentName: string;
	/** Rombel/kelas singkat (mis. "TK A (A)"). Opsional. */
	rombel?: string;
	/** Label jenis tagihan untuk dokumen detail invoice. Opsional. */
	jenisTagihan?: string;
	/** Keterangan tahun ajaran yang dicetak di kolom info. Opsional. */
	academicYear?: string;
	/** Tanggal surat; default hari ini. */
	date?: Date;
}

export interface SuratGreetingOptions {
	/** Nama siswa untuk kalimat "ananda {nama} masih belum melunasi...". */
	studentName: string;
	/** Bila false, salam pembuka diganti pesan singkat. */
	hasOutstanding: boolean;
}

export interface SuratTagihanOptions
	extends SuratAddressOptions,
		SuratGreetingOptions {}

/**
 * Blok alamat tujuan surat: tempat/tanggal, "Yth. Bapak/Ibu",
 * "Ananda {nama}", dan detail rombel/jenis. Ditampilkan di kolom kanan
 * bersebelahan dengan kop surat.
 */
export function buildSuratAddressHtml(opts: SuratAddressOptions): string {
	const name = escapePrintText(opts.studentName);
	const detail = [
		opts.rombel ? `Rombel: ${escapePrintText(opts.rombel)}` : "",
		opts.jenisTagihan
			? `Jenis Tagihan: ${escapePrintText(opts.jenisTagihan)}`
			: "",
	]
		.filter(Boolean)
		.join(" &middot; ");

	return `<div class="surat-info">
		<div class="surat-tanggal">${formatTanggalSurat(opts.date ?? new Date())}</div>
		<div class="surat-alamat">
			<p class="surat-yth">Yth. Bapak/Ibu</p>
			<p class="surat-nama">Ananda ${name}</p>
			${detail ? `<p class="surat-detail">${detail}</p>` : ""}
		</div>
		${opts.academicYear ? `<p class="surat-tahun">Tahun Ajaran: ${escapePrintText(opts.academicYear)}</p>` : ""}
	</div>`;
}

/** Salam pembuka (atau pesan singkat bila tidak ada tunggakan). */
export function buildSuratGreetingHtml(opts: SuratGreetingOptions): string {
	const name = escapePrintText(opts.studentName);
	if (!opts.hasOutstanding) {
		return `<p class="surat-bebas">Tidak ada tunggakan. Terima kasih atas kerja sama Bapak/Ibu.</p>`;
	}
	return `<div class="surat-salam">
		<p>Assalamualaikum Wr, Wb</p>
		<p>Salam silaturrahmi, disertai do’a semoga Alloh SWT senantiasa memberikan kekuatan, kesabaran dan naungan Rahmat-Nya dalam membimbing putra putri kita. Amiin.</p>
		<p>Selanjutnya kami memberitahukan bahwa, menurut catatan bagian administrasi PAUD UNGGULAN AL IZZAH, ananda ${name} masih belum melunasi beberapa biaya yang menjadi kewajiban Bapak/Ibu, Antara lain yaitu terlampir dibawah ini.</p>
	</div>`;
}

/** Gabungan blok alamat + salam (dipakai bila tidak butuh tata letak dua kolom). */
export function buildSuratOpeningHtml(opts: SuratTagihanOptions): string {
	return buildSuratAddressHtml(opts) + buildSuratGreetingHtml(opts);
}

/** Blok penutup surat. Hanya dipanggil saat ada tunggakan. */
export function buildSuratClosingHtml(): string {
	return `<div class="surat-penutup">
		<p>Besar harapan kami agar Bapak/Ibu segera menghubungi bagian administrasi PAUD UNGGULAN AL IZZAH untuk menyelesaikan kewajiban tersebut.</p>
		<p>Atas perhatiannya kami sampaikan terimakasih dan semoga Alloh senantiasa memudahkan dan melapangkan rizki Bapak/Ibu. Amiin.</p>
		<p>Wassalamualaikum Wr, Wb</p>
	</div>`;
}
