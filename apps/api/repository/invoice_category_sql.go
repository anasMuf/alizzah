package repository

// invoiceCategoryPosExpr adalah ekspresi SQL "pos" sebuah item tagihan.
//
// Item dispensasi disimpan sebagai invoice_item berkategori `dispensation`
// dengan amount negatif (potongan). Baris penyesuaian (`adjustment`, mis.
// kelebihan bayar daycare) juga bernilai negatif. Agar potongan MENGURANGI pos
// yang benar alih-alih berdiri sebagai bucket tersendiri, item tersebut
// dialihkan ke pos asalnya lewat `offset_category` (dispensasi diisi oleh
// backfill di cmd/api/main.go). Item lain memakai kategorinya apa adanya.
//
// Sifat penting: ekspresi ini hanya MEMINDAHKAN atribusi antar pos — jumlah
// total lintas pos tidak berubah. Baris negatif yang `offset_category`-nya
// kosong (seharusnya tidak ada) tetap jatuh ke bucket kategorinya sebagai sinyal
// data yang belum dipetakan.
//
// Mengasumsikan tabel `invoice_items` di-alias `ii`, dan dipakai pada SELECT
// maupun GROUP BY agar keduanya konsisten (PostgreSQL menolak alias di GROUP BY
// pada sebagian konteks).
const invoiceCategoryPosExpr = "CASE WHEN ii.category IN ('dispensation','adjustment') AND COALESCE(ii.offset_category,'') <> '' THEN ii.offset_category ELSE ii.category END"
