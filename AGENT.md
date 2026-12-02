# AGENT.md — Alizzah Manajemen

Panduan kerja untuk AI agent di repo ini. Baca dulu sebelum mengubah kode.

## Ringkasan Proyek

**Alizzah Manajemen** adalah platform ERP sekolah KB/TK (administrasi akademik,
keuangan, koperasi, SDM/penggajian) berbentuk **monorepo**: backend Go + frontend
React. Semua UI copy, komentar kode, dan pesan error ditulis dalam **Bahasa
Indonesia**; nama identifier/simbol dalam **Bahasa Inggris**.

## Tech Stack

| Layer | Teknologi |
|---|---|
| Monorepo | Nx 22, pnpm 10 workspaces |
| Backend | Go 1.25, Echo v4, GORM, PostgreSQL 16, JWT, swaggo, logrus |
| Frontend | React 19, TanStack Router (file-based), TanStack Query, Tailwind v4, jotai, react-hook-form + zod, sonner, lucide-react |
| Tooling FE | Vite 8, TypeScript 6 (strict), Biome 2 (lint+format), Orval (codegen), Vitest |
| Infra | Docker Compose, GHCR, GitHub Actions, nginx host |

## Struktur Repo

```
app/
├── apps/
│   ├── api/                 # Go backend (multi-binary)
│   │   ├── cmd/api/         # school-api   :8080 (akademik + keuangan)
│   │   ├── cmd/koperasi/    # koperasi-api :8081
│   │   ├── cmd/sdm/         # sdm-api      :8082
│   │   ├── internal/
│   │   │   ├── bootstrap/   # NewEcho / APIGroup / Run dipakai semua binary
│   │   │   ├── platform/    # infra lintas-modul (target migrasi)
│   │   │   ├── shared/      # Deps bersama (DB, ledger, dll)
│   │   │   └── modules/     # koperasi/, sdm/  ← pola baru: module→feature→layer
│   │   ├── handler/ service/ repository/ model/ dto/   ← legacy flat (modul sekolah)
│   │   ├── config/ middleware/ utility/ seeders/
│   │   └── docs/            # Swagger hasil generate
│   └── dashboard/           # React SPA :3000
│       └── src/
│           ├── routes/          # route TanStack (file-based)
│           ├── features/        # logika & UI per domain
│           ├── components/      # atoms / molecules / layout + ui.ts barrel
│           ├── api/             # endpoints/ model/ (Orval) + mutator
│           ├── store/  utils/  types/
│           └── routeTree.gen.ts # AUTO-GENERATED
├── docs/                    # ADR, PRD, ERD, epics, rencana implementasi
├── scripts/                 # SQL maintenance & backup
└── docker-compose.yml
```

> `apps/old/` kosong/peninggalan — jangan dijadikan referensi.

## Perintah

Jalankan dari root `app/`.

```bash
# Semua app (dev)
pnpm dev
pnpm build

# Backend (Go)
pnpm --filter api dev        # air hot-reload
pnpm --filter api build
cd apps/api && go vet ./... && go build ./... && go test ./... -count=1

# Frontend
pnpm --filter dashboard dev      # :3000
pnpm --filter dashboard build
pnpm --filter dashboard check    # Biome check (lint + format)
pnpm --filter dashboard lint
pnpm --filter dashboard format
pnpm --filter dashboard test     # vitest run

# Regenerate Swagger (flag WAJIB agar diff murni aditif)
cd apps/api && swag init -g cmd/api/main.go -o docs --parseInternal --parseDependency

# Regenerate client Orval (API harus running / swagger.json terbaru)
pnpm --filter dashboard generate:api
```

Catatan: `pnpm test` di root adalah stub yang sengaja error — pakai perintah per-app.

## Environment & Port

- `.env` di **root** `app/` dibaca kedua app (`vite.config.ts` pakai `envDir: "../../"`).
- Backend: `PORT` (8080), `KOPERASI_PORT` (8081), `SDM_PORT` (8082), `JWT_SECRET`, `DB_*`, `SSL_MODE`,
  `CORS_ALLOWED_ORIGINS`, serta `PUBLIC_APP_URL`, `PUBLIC_LINK_SECRET`, `WABLAS_*` untuk SDM.
- Frontend: `VITE_API_URL`, `VITE_KOPERASI_API_URL`, `VITE_SDM_API_URL` (di-bake saat build).
- `apps/dashboard/src/api/mutator/custom-instance.ts` merutekan request **berdasarkan prefix path**:
  `/v1/koperasi/*` → koperasi-api, `/v1/sdm/*` dan `/v1/public/*` → sdm-api, sisanya → school-api.

## Aturan Arsitektur Backend

### Modul baru (koperasi, sdm) — pola `module → feature → layer`

Satu fitur = satu package Go di `internal/modules/<module>/<feature>/`, berisi file per lapisan:

```
model.go       # model GORM + TableName()
dto.go         # request/response + toResponse() mapper
repository.go  # akses data (GORM)
service.go     # business logic
handler.go     # HTTP handler + RegisterRoutes
```

Module root (`koperasi.go`, `sdm.go`, `package <module>`) merangkai fitur dan mengekspos:

- `New(deps *shared.Deps) *Module`
- `RegisterRoutes(api *echo.Group)`
- `Models() []any` — agregasi model untuk `AutoMigrate`

Arah dependency: `feature → shared → platform`. Antar-fitur boleh impor **searah**;
hindari siklus. Lintas-modul lewat **interface yang di-inject saat wiring**, bukan
import konkret dalam-dalam.

### Modul sekolah (administrasi/keuangan) — layout legacy

Masih memakai folder flat `model/`, `dto/`, `service/`, `repository/`, `handler/` dan
di-wire di `cmd/api/main.go`. Saat mengubah modul ini, **ikuti lokasi file yang sudah
ada** — jangan memindahkannya ke `internal/modules` kecuali diminta eksplisit.

### Konvensi handler & respons

- Sukses: `dto.SuccessResponse{Message: "...", Data: ...}` (field `message`, `data`, opsional `meta`).
- Error: `dto.ErrorResponse{Status, Code, Message, Details}`; gunakan helper `fail(c, err)`
  yang memetakan error via `utility.GetErrorStatusAndCode`.
- Validasi request: `c.Bind(&req)` lalu `c.Validate(req)` (tag `validate:"..."`).
- Setiap endpoint wajib punya anotasi **swaggo** (`@Summary`, `@Tags`, `@Security ApiKeyAuth`,
  `@Param`, `@Success`, `@Router /v1/...`) agar Swagger & Orval ter-update.
- Model: embed `model.PrimaryKey` + `model.BaseModelTimeAt` (soft delete via `gorm.DeletedAt`),
  dan definisikan `TableName()` eksplisit.
- `koperasi_employees` adalah **VIEW** di atas `sdm_employees`; jangan migrasikan dari sisi koperasi.

### Multi-binary

- Tiap binary memigrasi tabel miliknya sendiri. Pakai `internal/bootstrap` untuk Echo,
  CORS, middleware, health check, dan graceful shutdown — jangan duplikasi setup.
- Binary baru = `cmd/<nama>/main.go` + resolusi port sendiri (`bootstrap.Port`).

## Aturan Arsitektur Frontend

- **Feature-first**: logika & UI tinggal di `src/features/<domain>/`. `src/routes/` adalah
  cangkang tipis (definisi route + guard + komposisi halaman). Ikuti pola dominan di
  fitur yang sedang kamu ubah — sejumlah route lama masih gemuk.
- Import alias: `#/*` dan `@/*` → `src/*` (dua-duanya aktif).
- Komponen UI bersama: impor dari `#/components/ui` (barrel Atomic Design:
  `Button`, `Badge`, `Input`, `ConfirmDialog`, `EmptyState`, `useToast`, dll). Jangan
  membuat ulang primitive yang sudah ada.
- Data fetching: TanStack Query. Letakkan hooks + query-key factory di
  `features/<domain>/.../api.ts` (contoh: `memberKeys`, `useMembers`, `useCreateMember`).
  Invalidasi cache via `queryClient.invalidateQueries`.
- Koperasi memakai client manual `kopGet` / `kopGetPaged` / `kopSend` di
  `features/koperasi/lib/client.ts` (bukan Orval, karena client Orval sekolah masih stale).
  Modul lain memakai hooks hasil generate Orval di `src/api/endpoints/`.
- Form: `react-hook-form` + resolvers + `zod`. Notifikasi: `useToast()`/sonner. Ikon: `lucide-react`.
- State global lintas fitur: `jotai` (`src/store/`); hindari prop drilling berlebihan.
- RBAC: gunakan `hasModule` / `useAccess` dari `features/auth/access.ts`
  (superadmin bypass semua modul). Route guard di `beforeLoad` dapat melempar `redirect`.

## Gaya Kode

- **Biome**: indentasi **tab**, tanda kutip **double**, organize-imports aktif.
  Jalankan `pnpm --filter dashboard check` sebelum selesai.
- TypeScript **strict**; hindari `any` bila memungkinkan. Ekspor **named** (bukan default),
  kecuali `export const Route = createFileRoute(...)` di file route.
- Komentar menjelaskan **mengapa**, bukan mengulang kode. Komentar & pesan user berbahasa Indonesia.
- Go: format `gofmt` standar; error dibungkus dengan `fmt.Errorf("...: %w", err)` bila perlu.

## Do & Don't

### Lakukan (Do)

- Ikuti pola modul/fitur yang sudah ada sebelum menulis kode baru.
- Tambahkan anotasi Swagger di setiap endpoint dan regenerasi bila kontrak API berubah.
- Tulis/perbarui test untuk logika yang berubah.
- Jalankan `pnpm --filter dashboard check` dan `go vet ./...` sebelum menyelesaikan task.
- Ambil sampel data dari database development lokal (`alizzah_test`), bukan dari produksi.
- Buka Pull Request untuk setiap perubahan (lihat alur Git di bawah).
- Minta konfirmasi developer sebelum merge ke `main` atau menjalankan deployment.

### Jangan (Don't)

- **Jangan commit** `.env`, secret, atau kredensial.
- **Jangan edit manual** file generated:
  - `apps/dashboard/src/routeTree.gen.ts` (dibuat plugin TanStack Router)
  - `apps/dashboard/src/api/endpoints/**` dan `src/api/model/**` (Orval)
  - `apps/api/docs/**` (swag) — regenerate dengan perintah di atas
- **Jangan** menyentuh `apps/old/`.
- **Jangan** mengubah skema DB, membuat migrasi destruktif, atau menjalankan SQL yang
  menghapus data tanpa konfirmasi user.
- **Jangan** menambah dependency tanpa justifikasi jelas atau menaikkan versi mayor.
- **Jangan** refactor lintas modul / rename file yang tidak diminta. Perubahan harus
  minimal, terfokus, dan mengikuti pola sekitar.
- **Jangan** memakai `log.Fatal` di jalur request; gunakan error handler yang ada.

## Alur Kerja Git & Deployment

Branch yang dipakai:

| Branch | Peran |
|---|---|
| `main` | Production. Hanya menerima merge dari `develop` lewat PR **setelah developer menyetujui deployment**. Merge ke `main` memicu build image & deploy otomatis (CI/CD). |
| `develop` | Integrasi. Target PR untuk semua fitur. |
| `feat/<nama-singkat>` | Cabang kerja, dibuat dari `develop` (contoh: `feat/laporan-kas-koperasi`). |

Alur kerja (end-to-end sampai deployment):

1. **Sinkronisasi** — `git switch develop && git pull`.
2. **Branch kerja** — `git switch -c feat/<nama>` dari `develop`.
3. **Implementasi & commit** — ikuti konvensi commit di bawah (divalidasi commitlint).
4. **Push & PR** — push branch, buka **Pull Request ke `develop`**.
5. **CI gate** — tunggu `api-check` & `web-check` hijau; perbaiki bila merah.
6. **Review & merge ke `develop`** — setelah disetujui reviewer.
7. **Persiapan rilis** — buka PR `develop` → `main`; jelaskan perubahan & dampak deploy.
8. **Konfirmasi developer (WAJIB)** — minta persetujuan eksplisit sebelum merge ke `main`.
9. **Merge ke `main`** — memicu CI build image & push ke GHCR.
10. **Deploy** — hanya dijalankan setelah developer mengonfirmasi. Jangan merge/push ke
    `main`, menjalankan deploy manual, `docker compose up`, atau memicu pipeline produksi
    tanpa persetujuan.

Aturan:

- Jangan push langsung ke `main` atau `develop` — selalu lewat PR.
- Jangan merge PR saat CI merah atau masih ada konflik.
- `main` harus selalu dalam kondisi deployable.
- **Deployment butuh konfirmasi developer.** Agent tidak boleh memicu deployment
  (termasuk merge ke `main`) tanpa persetujuan eksplisit.
- Jangan menyertakan file generated atau secret di commit/PR.

## Konvensi Commit & Branch

Pesan commit mengikuti **Conventional Commits** dan divalidasi otomatis oleh
`commitlint` lewat hook lefthook `commit-msg`.

Format: `<type>(<scope>): <subject>`

- Tipe: `feat`, `fix`, `hotfix`, `docs`, `refactor`, `perf`, `test`, `style`,
  `build`, `ci`, `chore`, `revert`.
- `scope` opsional; isi dengan modul terkait: `api`, `dashboard`, `koperasi`,
  `sdm`, `keuangan`, `auth`.
- `subject` imperatif, singkat (≤ 100 karakter), tanpa titik di akhir.
- Breaking change: `feat(api)!: ...` atau footer `BREAKING CHANGE: ...`.
- Boleh Bahasa Indonesia atau Inggris, tapi konsisten.

Contoh:

```
feat(koperasi): tambah laporan kas harian
fix(keuangan): perbaiki saldo tagihan soft delete
docs: perbarui alur deploy di AGENT.md
```

Prefix branch:

| Prefix | Kegunaan |
|---|---|
| `feat/` | Fitur baru |
| `fix/` | Perbaikan bug non-darurat |
| `hotfix/` | Bug darurat produksi (dari `main`) |
| `refactor/` | Restrukturisasi tanpa fitur |
| `docs/` | Dokumentasi |
| `test/` | Test |
| `chore/` | Config/script/dependency |
| `perf/` | Optimasi performa |
| `ci/` | Pipeline |

Gunakan `kebab-case`, huruf kecil, singkat-deskriptif (mis. `feat/koperasi-laporan-kas`).

## Akses Database Lokal

Untuk mengambil **sampel data dari database development**, gunakan **PostgreSQL lokal** dengan nama database **`alizzah_test`**.

- Host `localhost`, port `5432` (default); user/password mengikuti `.env` lokal.
- Contoh: `psql -h localhost -U <user> -d alizzah_test`
- Query sampel harus **read-only** (`SELECT`); jangan `UPDATE`/`DELETE`/migrasi destruktif tanpa konfirmasi user.
- Jangan mengambil sampel dari database produksi.
- Jangan menyalin data pribadi sensitif (nama/telepon/alamat asli) ke fixture atau commit.

## Gotcha yang Perlu Diketahui

- `swag init` tanpa `--parseInternal --parseDependency` menyebabkan diff besar & nama
  definisi `internal/modules/*` berubah. Selalu pakai flag tersebut.
- Perintah `swag init` saat ini dapat gagal karena error pre-existing di modul SDM —
  laporkan, jangan "memperbaiki" dengan menghapus anotasi.
- `VITE_*` di-bake saat build; mengubahnya butuh rebuild image.
- Laporan/agregasi sering butuh `Unscoped()` karena soft delete; periksa pola query
  yang ada sebelum menambah filter.
- Frontend koperasi/SDM menjangkau binary berbeda — pastikan prefix path endpoint
  (`/v1/koperasi/...`, `/v1/sdm/...`, `/v1/public/...`) benar agar routing tidak salah.

## Testing & Quality Gate

- Go: `go test ./...` (testify). Test diletakkan `*_test.go` di package yang sama.
- Frontend: Vitest, test dicolocate (`*.test.ts`, contoh di `features/keuangan/`).
- Pre-commit (lefthook): `biome check --write --staged` + `go vet ./...`.
- Commit-msg (lefthook): `commitlint --edit` memvalidasi format Conventional Commits.
- CI (`.github/workflows/cicd.yml`) menjalankan `go vet/build/test` dan
  `dashboard check/test/build` di PR & push ke `main`/`develop`.

## Definition of Done

- [ ] Perubahan mengikuti pola modul/fitur di sekitarnya.
- [ ] `go vet ./...` dan `go build ./...` (jika backend) lulus.
- [ ] `pnpm --filter dashboard check` (jika frontend) lulus.
- [ ] Test relevan ditambah/diperbarui dan `go test ./...` / `vitest run` lulus.
- [ ] Anotasi Swagger diperbarui; Orval diregenerasi bila kontrak API berubah
      (atau dicatat sebagai follow-up).
- [ ] Tidak ada file generated, secret, atau perubahan tak terkait yang ikut ter-commit.

## Dokumentasi Rujukan

- `docs/architecture/adr-001-modular-structure.md` — struktur modular backend & frontend
- `docs/architecture/adr-002-deployment-multi-binary.md` — topologi multi-binary
- `docs/DEPLOYMENT.md` — deployment VPS/nginx/Docker/CI
- `docs/README.md` — alur PRD → UX flow → UI spec → ERD → API contract
- `docs/core/prd.md`, `docs/core/erd.md`, `docs/core/api-contract.md`
- `docs/koperasi/`, `docs/sdm/plan.md` — spec modul terkait
