/**
 * HTML Print Utility
 *
 * Membuka jendela baru dengan HTML murni untuk dicetak,
 * bukan mencetak halaman web secara langsung (bukan window.print() di halaman utama).
 */

export interface PrintOptions {
	/** Judul dokumen (untuk <title>) */
	title?: string;
	/** URL logo (path absolut dari public/, misal "/logo192.png") */
	logo?: string;
	/** Nama sekolah / institusi di header */
	schoolName?: string;
	/** Subtitle opsional di bawah nama sekolah */
	subtitle?: string;
	/** HTML blok alamat tujuan (tanggal, Yth.) untuk header dua kolom di samping kop. */
	addressHtml?: string;
	/** Orientasi kertas */
	orientation?: "portrait" | "landscape";
	/** Ukuran kertas */
	pageSize?: "A4" | "A5" | "letter" | "legal";
	/** Margin halaman (CSS) */
	margin?: string;
	// ── Tanda tangan ──
	/** URL gambar tanda tangan (path dari public/, misal "/ttd-yayasan.png") */
	signature?: string;
	/** Nama penanda tangan */
	signatoryName?: string;
	/** Jabatan penanda tangan */
	signatoryTitle?: string;
}

interface ResolvedPrintOptions
	extends Required<
		Omit<
			PrintOptions,
			"subtitle" | "signatoryName" | "signatoryTitle" | "addressHtml"
		>
	> {
	subtitle: string;
	signatoryName: string;
	signatoryTitle: string;
	addressHtml: string;
	/** Gambar kop surat bawaan (dipakai bila admin belum mengunggah logo). */
	letterhead: string;
	/** True bila admin sudah mengunggah logo sendiri via Pengaturan. */
	customLogo: boolean;
}

const DEFAULTS: ResolvedPrintOptions = {
	title: "Cetak",
	logo: "/logo192.png",
	schoolName: "PAUD UNGGULAN AL-IZZAH MOJOKERTO",
	subtitle: "",
	orientation: "portrait",
	pageSize: "A4",
	margin: "10mm",
	signature: "/ttd-yayasan.png",
	signatoryName: "",
	signatoryTitle: "",
	addressHtml: "",
	letterhead: "/kop-surat.png",
	customLogo: false,
};

/** API base URL tanpa trailing /api */
function apiBase(): string {
	// Di production, API dan frontend satu domain — relative path cukup.
	// Di development, prefix dengan VITE_API_URL.
	if (import.meta.env.DEV) {
		const raw = import.meta.env.VITE_API_URL || "http://localhost:8080/api";
		return raw.replace(/\/api\/?$/, "");
	}
	return "";
}

/** Normalisasi path gambar dari relative ke absolute (hanya di dev) */
function normalizeUrl(path: string): string {
	if (!path || path.startsWith("http://") || path.startsWith("https://"))
		return path;
	return apiBase() + path;
}

/** Baca setting dari localStorage (cache dari API) */
function readSetting(key: string): string {
	try {
		const raw = localStorage.getItem("app_settings");
		if (!raw) return "";
		const settings = JSON.parse(raw);
		const val = settings[key] || "";
		// Normalisasi URL gambar
		if (key === "logo_url" || key === "signature_url") {
			return normalizeUrl(val);
		}
		return val;
	} catch {
		return "";
	}
}

/** Simpan settings ke localStorage (dipanggil dari halaman pengaturan) */
export function cacheAppSettings(settings: Record<string, string>): void {
	try {
		localStorage.setItem("app_settings", JSON.stringify(settings));
	} catch {
		// ignore quota errors
	}
}

/** Gabungkan defaults + setting tersimpan + opsi pemanggil. */
function resolveOptions(options: PrintOptions = {}): ResolvedPrintOptions {
	const stored = {
		logo: readSetting("logo_url"),
		signature: readSetting("signature_url"),
		signatoryName: readSetting("signatory_name"),
		signatoryTitle: readSetting("signatory_title"),
	};
	return {
		...DEFAULTS,
		logo: stored.logo || DEFAULTS.logo,
		signature: stored.signature || DEFAULTS.signature,
		signatoryName: stored.signatoryName || DEFAULTS.signatoryName,
		signatoryTitle: stored.signatoryTitle || DEFAULTS.signatoryTitle,
		customLogo: stored.logo !== "",
		...options,
		addressHtml: options.addressHtml ?? "",
	};
}

/** Tanggal cetak yang konsisten untuk footer. */
function printDateString(): string {
	return new Date().toLocaleDateString("id-ID", {
		day: "numeric",
		month: "long",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

/** Header sekolah: kop surat di kiri + blok alamat di kanan (atau banner). */
function buildHeaderHtml(opts: ResolvedPrintOptions): string {
	// Bila admin belum mengunggah logo sendiri, pakai gambar kop surat.
	if (!opts.customLogo && opts.letterhead) {
		// Dua kolom: kop di kiri, tanggal/Yth. di kanan.
		if (opts.addressHtml) {
			return `<div class="print-header print-header--letterhead">
				<img src="${escapeAttr(opts.letterhead)}" class="letterhead" alt="Kop Surat" />
				<div class="letterhead-address">
					${opts.addressHtml}
					${opts.subtitle ? `<p class="letterhead-subtitle">${escapeHtml(opts.subtitle)}</p>` : ""}
				</div>
			</div>`;
		}
		// Tanpa blok alamat: banner lebar di tengah.
		return `<div class="print-header print-header--letterhead print-header--banner">
				<img src="${escapeAttr(opts.letterhead)}" class="letterhead" alt="Kop Surat" />
				${opts.subtitle ? `<p class="letterhead-subtitle">${escapeHtml(opts.subtitle)}</p>` : ""}
			</div>`;
	}
	return `<div class="print-header">
			${opts.logo ? `<img src="${escapeAttr(opts.logo)}" class="logo" alt="Logo" />` : ""}
			<div class="header-text text-center">
				<h1>${escapeHtml(opts.schoolName)}</h1>
				${opts.subtitle ? `<p class="subtitle">${escapeHtml(opts.subtitle)}</p>` : ""}
			</div>
		</div>`;
}

/** Blok tanda tangan (kosong bila tidak dikonfigurasi). */
function buildSignatureHtml(opts: ResolvedPrintOptions): string {
	if (!opts.signatoryName && !opts.signature) return "";
	return `<div class="signature-section">
			<div class="signature-box">
				<p class="signature-label">Mengetahui,</p>
				${opts.signatoryTitle ? `<p class="signature-title">${escapeHtml(opts.signatoryTitle)}</p>` : ""}
				${opts.signature ? `<div class="signature-img-wrapper"><img src="${escapeAttr(opts.signature)}" class="signature-img" alt="Tanda Tangan" /></div>` : `<div class="signature-placeholder">&nbsp;</div>`}
				<div class="signature-line"></div>
				<p class="signature-name">${escapeHtml(opts.signatoryName)}</p>
			</div>
		</div>`;
}

/** Footer dokumen. */
function buildFooterHtml(dateStr: string): string {
	return `<div class="print-footer">
		<p>Dokumen ini dicetak secara otomatis oleh sistem Alizzah Manajemen</p>
		<p>Tanggal cetak: ${dateStr}</p>
	</div>`;
}

/**
 * Bungkus body HTML menjadi dokumen cetak lengkap (head + style + script print).
 * Hanya berisi CSS dan script; header/signature/footer disusun oleh pemanggil
 * agar halaman tunggal dan halaman massal bisa berbagi style yang sama.
 */
function buildPrintDocument(
	title: string,
	bodyHtml: string,
	pageCss: string,
): string {
	return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<style>
	${pageCss}
	${PRINT_STYLES}
</style>
</head>
<body>
	${bodyHtml}
	<script>
		// Tutup tab cetak otomatis setelah dialog cetak ditutup, baik saat
		// mencetak maupun menekan Cancel, agar tidak menyisakan tab kosong.
		window.addEventListener('afterprint', function () {
			setTimeout(function () { window.close(); }, 150);
		});

		// Tunggu semua gambar dimuat, lalu cetak
		var images = document.querySelectorAll('img');
		var loaded = 0;
		var total = images.length;

		function tryPrint() {
			loaded++;
			if (loaded >= total) {
				setTimeout(function() { window.print(); }, 300);
			}
		}

		if (total === 0) {
			setTimeout(function() { window.print(); }, 300);
		} else {
			images.forEach(function(img) {
				if (img.complete) {
					tryPrint();
				} else {
					img.onload = tryPrint;
					img.onerror = tryPrint;
				}
			});
		}
	</script>
</body>
</html>`;
}

/** Buka dokumen HTML di jendela baru dan picu dialog cetak. */
function writePrintDocument(fullHtml: string): void {
	const printWindow = window.open("", "_blank");
	if (!printWindow) {
		alert(
			"Pop-up diblokir oleh browser. Izinkan pop-up untuk situs ini agar dapat mencetak.",
		);
		return;
	}

	printWindow.document.write(fullHtml);
	printWindow.document.close();
}

/**
 * Membuka jendela print baru dengan konten HTML dan memicu dialog cetak browser.
 *
 * @param innerHtml - Konten HTML yang akan dicetak (hanya bagian body, tanpa <body> tag)
 * @param options - Konfigurasi print (logo, nama sekolah, dll)
 */
export function openPrintWindow(
	innerHtml: string,
	options: PrintOptions = {},
): void {
	const opts = resolveOptions(options);
	const dateStr = printDateString();

	const bodyHtml = `${buildHeaderHtml(opts)}

	${innerHtml}

	${buildSignatureHtml(opts)}

	${buildFooterHtml(dateStr)}`;

	writePrintDocument(
		buildPrintDocument(opts.title, bodyHtml, buildPageCss(opts)),
	);
}

export interface BulkPrintPage {
	/** Konten HTML halaman (tanpa header/tanda tangan/footer — ditambahkan otomatis). */
	html: string;
	/** Blok alamat tujuan untuk header dua kolom (opsional). */
	addressHtml?: string;
}

/**
 * Cetak dokumen multi-halaman, SATU halaman per item, masing-masing dengan
 * header sekolah dan blok tanda tangan sendiri (dipakai untuk cetak tagihan
 * massal agar setiap lembar siswa bisa dipisah dan dibagikan).
 *
 * Berbeda dengan {@link openPrintWindow} yang hanya memasang header di awal
 * dokumen, setiap halaman di sini dapat berdiri sendiri.
 */
export function openBulkPrintWindow(
	pages: BulkPrintPage[],
	options: PrintOptions = {},
): void {
	if (pages.length === 0) return;

	const opts = resolveOptions(options);
	const dateStr = printDateString();

	const bodyHtml = pages
		.map(
			(page) => `<section class="print-page">
	${buildHeaderHtml({ ...opts, addressHtml: page.addressHtml ?? "" })}

	${page.html}

	${buildSignatureHtml(opts)}

	${buildFooterHtml(dateStr)}
</section>`,
		)
		.join("\n");

	writePrintDocument(
		buildPrintDocument(opts.title, bodyHtml, buildPageCss(opts)),
	);
}

/** Aturan @page per-dokumen (ukuran, orientasi, margin). */
function buildPageCss(opts: ResolvedPrintOptions): string {
	return `@page { size: ${opts.pageSize} ${opts.orientation}; margin: ${opts.margin}; }`;
}

/** Escape teks agar aman disisipkan ke HTML dokumen cetak. */
export function escapePrintText(str: unknown): string {
	return escapeHtml(str == null ? "" : String(str));
}

/** Escape HTML entities */
function escapeHtml(str: string): string {
	return str
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

/** Escape attribute values */
function escapeAttr(str: string): string {
	return str
		.replace(/"/g, "&quot;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

const PRINT_STYLES = `*, *::before, *::after {
			box-sizing: border-box;
			margin: 0;
			padding: 0;
		}
		body {
			font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
			font-size: 12px;
			color: #1f2937;
			line-height: 1.6;
			-webkit-print-color-adjust: exact;
			print-color-adjust: exact;
		}

		/* ===== HEADER ===== */
		.print-header {
			display: flex;
			align-items: center;
			gap: 16px;
			border-bottom: 2px solid #1f2937;
			padding-bottom: 12px;
			margin-bottom: 20px;
		}
		.print-header--letterhead {
			display: flex;
			align-items: flex-start;
			justify-content: space-between; /* kop menempel margin kiri, info margin kanan */
			gap: 16px;
			width: 100%;
			border-bottom: none;
			padding-bottom: 0;
			margin-bottom: 16px;
		}
		.print-header--letterhead .letterhead {
			/* Kop di kolom kiri; tinggi dibatasi agar tidak memakan halaman. */
			display: block;
			flex: 0 0 auto;
			width: 45%;
			max-width: 55%;
			height: auto;
			max-height: 26mm;
			object-fit: contain;
		}
		.print-header--letterhead .letterhead-address {
			flex: 0 1 auto;
			max-width: 50%;
			font-size: 12px;
			line-height: 1.6;
		}
		.print-header--letterhead .letterhead-address .surat-alamat {
			margin-bottom: 0;
		}
		.surat-info {
			text-align: left;
		}
		.surat-info .surat-tanggal {
			text-align: right;
		}
		.surat-tahun {
			font-size: 11px;
			color: #374151;
			margin-top: 2px;
		}
		/* Banner: tanpa blok alamat, kop selebar konten di tengah. */
		.print-header--banner {
			display: block;
		}
		.print-header--banner .letterhead {
			width: auto;
			max-width: 100%;
			max-height: 24mm;
			margin: 0 auto;
		}
		.print-header--letterhead .letterhead-subtitle {
			text-align: center;
			font-size: 11px;
			color: #6b7280;
			margin-top: 6px;
		}
		.print-header .logo {
			width: 56px;
			height: 56px;
			object-fit: contain;
			flex-shrink: 0;
		}
		.print-header .header-text {
			flex: 1;
		}
		.print-header h1 {
			font-size: 16px;
			font-weight: 700;
			letter-spacing: 0.5px;
			margin-bottom: 2px;
			color: #111827;
		}
		.print-header .subtitle {
			font-size: 11px;
			color: #6b7280;
			margin-top: 2px;
		}

		/* ===== TABLES ===== */
		table {
			width: 100%;
			border-collapse: collapse;
			margin-bottom: 16px;
		}
		table thead th {
			text-align: left;
			font-size: 11px;
			font-weight: 600;
			padding: 7px 8px;
			border-bottom: 2px solid #1f2937;
			background-color: #f9fafb;
			color: #111827;
			white-space: nowrap;
		}
		table tbody td {
			padding: 6px 8px;
			border-bottom: 1px solid #e5e7eb;
			font-size: 11px;
			vertical-align: top;
		}
		table tfoot td {
			padding: 8px;
			font-size: 11px;
			font-weight: 600;
		}
		table .border-t-foot {
			border-top: 2px solid #1f2937;
		}

		/* ===== TABEL KWITANSI (rapat agar muat A5) ===== */
		table.kwitansi-table thead th {
			padding: 4px 6px;
			font-size: 10px;
		}
		table.kwitansi-table tbody td {
			padding: 3px 6px;
			font-size: 10px;
			word-break: break-word;
		}
		table.kwitansi-table tbody tr {
			break-inside: avoid;
			page-break-inside: avoid;
		}
		table.kwitansi-table tfoot td {
			padding: 5px 6px;
			font-size: 11px;
		}
		table.kwitansi-table .text-lg {
			font-size: 13px;
		}

		/* ===== UTILITIES ===== */
		.text-right  { text-align: right; }
		.text-center { text-align: center; }
		.text-left   { text-align: left; }
		.font-bold   { font-weight: 700; }
		.font-mono   { font-family: "SF Mono", "Fira Code", "Fira Mono", "Roboto Mono", monospace; }
		.text-sm     { font-size: 10px; }
		.text-base   { font-size: 12px; }
		.text-lg     { font-size: 14px; }
		.text-xl     { font-size: 16px; }
		.text-gray   { color: #6b7280; }
		.text-red    { color: #dc2626; }
		.text-green  { color: #16a34a; }
		.text-amber  { color: #d97706; }
		.bg-red-50   { background-color: #fef2f2; }
		.bg-green-50 { background-color: #f0fdf4; }
		.bg-amber-50 { background-color: #fffbeb; }
		.bg-gray-50  { background-color: #f9fafb; }
		.uppercase   { text-transform: uppercase; }
		.letter-spacing { letter-spacing: 0.5px; }

		.mb-2  { margin-bottom: 8px; }
		.mb-4  { margin-bottom: 16px; }
		.mb-6  { margin-bottom: 24px; }
		.mt-2  { margin-top: 8px; }
		.mt-4  { margin-top: 16px; }
		.mt-8  { margin-top: 32px; }
		.mr-2  { margin-right: 8px; }
		.p-2  { padding: 8px; }
		.p-4  { padding: 16px; }
		.py-2 { padding-top: 8px; padding-bottom: 8px; }
		.py-3 { padding-top: 12px; padding-bottom: 12px; }
		.px-3 { padding-left: 12px; padding-right: 12px; }

		.rounded { border-radius: 4px; }
		.border { border: 1px solid #e5e7eb; }
		.border-b { border-bottom: 1px solid #e5e7eb; }
		.border-t { border-top: 1px solid #e5e7eb; }
		.border-b-2 { border-bottom: 2px solid #1f2937; }

		.inline-block { display: inline-block; }

		.grid-2 {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: 16px;
		}
		.grid-3 {
			display: grid;
			grid-template-columns: 1fr 1fr 1fr;
			gap: 12px;
		}

		.badge {
			display: inline-block;
			padding: 2px 8px;
			border-radius: 9999px;
			font-size: 10px;
			font-weight: 600;
		}
		.badge-success { background: #dcfce7; color: #166534; }
		.badge-warning { background: #fef3c7; color: #92400e; }
		.badge-danger  { background: #fee2e2; color: #991b1b; }

		.space-y-1 > * + * { margin-top: 4px; }
		.space-y-2 > * + * { margin-top: 8px; }
		.gap-x-8 > * + * { margin-left: 0; }

		/* ===== SURAT / SALAM ===== */
		.surat-tanggal {
			text-align: right;
			font-size: 11px;
			margin-bottom: 12px;
		}
		.surat-alamat {
			margin-bottom: 16px;
			font-size: 12px;
			line-height: 1.6;
		}
		.surat-alamat .surat-yth {
			margin-bottom: 2px;
		}
		.surat-alamat .surat-nama {
			font-weight: 700;
		}
		.surat-alamat .surat-detail {
			font-size: 11px;
			color: #374151;
			margin-top: 2px;
		}
		.surat-salam {
			text-align: justify;
			font-size: 12px;
			line-height: 1.7;
			margin-bottom: 16px;
		}
		.surat-salam p + p {
			margin-top: 8px;
		}
		.surat-bebas {
			font-size: 12px;
			margin-bottom: 16px;
		}
		.surat-penutup {
			text-align: justify;
			font-size: 12px;
			line-height: 1.7;
			margin-top: 20px;
		}
		.surat-penutup p + p {
			margin-top: 8px;
		}

		/* ===== SIGNATURE ===== */
		.signature-section {
			display: flex;
			justify-content: flex-end;
			margin-top: 48px;
			margin-bottom: 16px;
		}
		.signature-box {
			text-align: center;
			min-width: 180px;
		}
		.signature-label {
			font-size: 11px;
			color: #374151;
			margin-bottom: 2px;
		}
		.signature-title {
			font-size: 11px;
			font-weight: 600;
			color: #1f2937;
			margin-bottom: 24px;
		}
		.signature-img-wrapper {
			display: inline-block;
			margin-bottom: 4px;
		}
		.signature-img {
			max-width: 140px;
			max-height: 60px;
			object-fit: contain;
		}
		.signature-placeholder {
			height: 60px;
		}
		.signature-line {
			width: 100%;
			border-bottom: 1px solid #1f2937;
			margin: 8px 0 4px;
		}
		.signature-name {
			font-size: 11px;
			font-weight: 600;
			color: #1f2937;
			margin-top: 4px;
		}

		/* ===== FOOTER ===== */
		.print-footer {
			margin-top: 40px;
			padding-top: 16px;
			border-top: 1px solid #d1d5db;
			text-align: center;
			font-size: 10px;
			color: #9ca3af;
		}

		/* ===== IMAGE HANDLING ===== */
		img {
			max-width: 100%;
			height: auto;
		}
		img.logo {
			/* Logo tidak boleh pecah saat print */
			image-rendering: auto;
		}

		/* ===== PAGE BREAK CONTROL ===== */
		.break-before { page-break-before: always; }
		.break-after  { page-break-after: always; }
		.break-inside-avoid { page-break-inside: avoid; }

		/* Setiap halaman massal dipisah; halaman terakhir tidak perlu break. */
		.print-page { break-after: page; page-break-after: always; }
		.print-page:last-child { break-after: auto; page-break-after: auto; }

		/* ===== RESPONSIVE PRINT ===== */
		@media print {
			body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
		}`;
