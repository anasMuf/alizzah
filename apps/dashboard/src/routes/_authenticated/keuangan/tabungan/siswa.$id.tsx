import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Banknote, ChevronRight, Printer } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import {
	type TabunganSiswaReportData,
	type TabunganSiswaRow,
	useGetReportsTabunganSiswa,
} from "#/api/endpoints/reports/tabungan";
import {
	useGetV1StudentsIdSavings,
	usePostV1StudentsIdSavingsWithdrawals,
} from "#/api/endpoints/savings/savings";
import { useGetV1StudentsId } from "#/api/endpoints/students/students";
import { Button, FormField, SlideOver, useToast } from "#/components/ui";
import { formatCurrency, formatDate } from "../../../../utils/format";
import { openPrintWindow } from "../../../../utils/print";

export const Route = createFileRoute(
	"/_authenticated/keuangan/tabungan/siswa/$id",
)({
	component: DetailTabunganSiswaPage,
	validateSearch: (search: Record<string, unknown>) => ({
		page: (typeof search.page === "number"
			? search.page
			: typeof search.page === "string"
				? Number.parseInt(search.page, 10) || 1
				: undefined) as number | undefined,
	}),
});

function DetailTabunganSiswaPage() {
	const { id } = Route.useParams();
	const queryClient = useQueryClient();
	const { addToast } = useToast();

	const { data: studentResp, isLoading: isStudentLoading } = useGetV1StudentsId(
		Number(id),
	);
	const student = (studentResp?.data as any)?.data;

	const { data: savingsResp, isLoading: isSavingsLoading } =
		useGetV1StudentsIdSavings(Number(id), {
			query: { enabled: !!id },
		});
	const savings = (savingsResp?.data as any)?.data;

	const [isWithdrawOpen, setIsWithdrawOpen] = useState(false);
	const [withdrawAmount, setWithdrawAmount] = useState("");
	const [withdrawNotes, setWithdrawNotes] = useState("");
	const [withdrawApplyAdminFee, setWithdrawApplyAdminFee] = useState(false);

	// Sync guard — cegah double-submit
	const withdrawGuard = useRef(false);

	const withdrawMutation = usePostV1StudentsIdSavingsWithdrawals({
		mutation: {
			onSuccess: (response: any) => {
				withdrawGuard.current = false;
				const data = response?.data?.data;
				if (data?.admin_fee > 0) {
					addToast({
						variant: "success",
						title: "Berhasil",
						message: `Penarikan berhasil. Biaya admin: ${formatCurrency(data.admin_fee)}, diterima: ${formatCurrency(data.net_amount)}`,
					});
				} else {
					addToast({
						variant: "success",
						title: "Berhasil",
						message: "Penarikan saldo berhasil diproses.",
					});
				}
				queryClient.invalidateQueries({
					queryKey: ["/v1/students", id, "savings"],
				});
				queryClient.invalidateQueries({
					queryKey: [`/v1/reports/savings/students/${id}`],
				});
				setIsWithdrawOpen(false);
				setWithdrawAmount("");
				setWithdrawNotes("");
				setWithdrawApplyAdminFee(false);
			},
			onError: (err: any) => {
				withdrawGuard.current = false;
				addToast({
					variant: "error",
					title: "Gagal",
					message: err.message || "Gagal memproses penarikan.",
				});
			},
		},
	});

	// Running balance — always loaded (no date filter = all time)
	const { data: reportResp, isLoading: isReportLoading } =
		useGetReportsTabunganSiswa(Number(id), undefined, {
			query: { enabled: !!id },
		});
	const report = ((reportResp as any)?.data as any)?.data as
		| TabunganSiswaReportData
		| undefined;
	const reportRows: TabunganSiswaRow[] = report?.rows || [];
	// Tampilan daftar: tanggal terbaru di atas. Saldo tiap baris tetap hasil
	// perhitungan kronologis backend, jadi cukup dibalik untuk ditampilkan.
	const displayRows = [...reportRows].reverse();

	// Print report state
	const [showPrintFilter, setShowPrintFilter] = useState(false);
	const [printStartDate, setPrintStartDate] = useState("");
	const [printEndDate, setPrintEndDate] = useState("");
	const [printReady, setPrintReady] = useState(false);

	const { data: printReportResp, isLoading: isPrintLoading } =
		useGetReportsTabunganSiswa(
			Number(id),
			{
				...(printStartDate ? { start_date: printStartDate } : {}),
				...(printEndDate ? { end_date: printEndDate } : {}),
			},
			{ query: { enabled: printReady && !!id } },
		);
	const printReport = printReady
		? ((printReportResp as any)?.data as any)?.data
		: null;
	const printRows: TabunganSiswaRow[] = printReport?.rows || [];

	const handleGenerateReport = () => {
		setPrintReady(true);
	};

	const handlePrint = () => {
		if (!printReport) return;

		const esc = (s: string) =>
			s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

		const rowsHtml = printRows
			.map(
				(row: TabunganSiswaRow, idx: number) => `
				<tr>
					<td>${idx + 1}.</td>
					<td>${formatDate(row.date)}</td>
					<td>${esc(row.description)}</td>
					<td class="text-right">${row.debit ? formatCurrency(row.debit) : ""}</td>
					<td class="text-right">${row.credit ? formatCurrency(row.credit) : ""}</td>
					<td class="text-right">${formatCurrency(row.saldo)}</td>
				</tr>`,
			)
			.join("");

		const totalRow =
			printRows.length > 0
				? `
			<tr class="bg-gray-50 border-t-foot font-bold">
				<td colspan="3">Total</td>
				<td class="text-right">${formatCurrency(printReport.total_debit)}</td>
				<td class="text-right">${formatCurrency(printReport.total_credit)}</td>
				<td></td>
			</tr>`
				: "";

		const emptyRow =
			printRows.length === 0
				? `<tr><td colspan="6" class="text-center py-6 text-gray">Tidak ada transaksi pada periode ini.</td></tr>`
				: "";

		const content = `
		<table class="mb-4">
			<thead>
				<tr>
					<th>Nama Siswa</th>
					<th>Jenis Kelamin</th>
					<th>Rombel</th>
					<th>Periode</th>
				</tr>
			</thead>
			<tbody>
				<tr>
					<td><strong>${esc(printReport.student.full_name)}</strong></td>
					<td>${student?.gender === "L" ? "Laki-laki" : student?.gender === "P" ? "Perempuan" : "-"}</td>
					<td>${esc(printReport.student.class_group || student?.active_enrollment?.class_group?.name || "-")}${student?.active_enrollment?.class_group?.level ? ` (${student.active_enrollment.class_group.level})` : ""}</td>
					<td>${esc(printReport.period.start_date)} — ${esc(printReport.period.end_date)}</td>
				</tr>
			</tbody>
		</table>

		<table>
			<thead>
				<tr>
					<th>No.</th>
					<th>Tanggal</th>
					<th>Keterangan</th>
					<th class="text-right">Debit</th>
					<th class="text-right">Kredit</th>
					<th class="text-right">Saldo</th>
				</tr>
			</thead>
			<tbody>
				<tr class="bg-gray-50">
					<td colspan="3" class="text-gray"><em>Saldo Awal</em></td>
					<td></td><td></td>
					<td class="text-right font-bold">${formatCurrency(printReport.saldo_awal)}</td>
				</tr>
				${rowsHtml}
				${emptyRow}
				${totalRow}
				<tr class="bg-gray-100 border-t font-bold">
					<td colspan="3">Saldo Akhir</td>
					<td></td><td></td>
					<td class="text-right">${formatCurrency(printReport.saldo_akhir)}</td>
				</tr>
			</tbody>
		</table>`;

		openPrintWindow(content, {
			title: `Laporan Tabungan — ${printReport.student.full_name}`,
			subtitle: "Laporan Tabungan Umum Per Siswa",
		});
	};

	const handleClosePrint = () => {
		setShowPrintFilter(false);
		setPrintReady(false);
		setPrintStartDate("");
		setPrintEndDate("");
	};

	const handleCloseWithdraw = useCallback(() => {
		setIsWithdrawOpen(false);
		setWithdrawApplyAdminFee(false);
	}, []);

	const handleWithdraw = (e: React.FormEvent) => {
		e.preventDefault();
		if (withdrawGuard.current) return;
		withdrawGuard.current = true;
		if (Number(withdrawAmount) > (savings?.general?.balance || 0)) {
			addToast({
				variant: "error",
				title: "Validasi Gagal",
				message: "Nominal penarikan tidak boleh melebihi saldo Tabungan Umum.",
			});
			return;
		}

		withdrawMutation.mutate({
			id: Number(id),
			data: {
				amount: Number(withdrawAmount),
				notes: withdrawNotes,
				apply_admin_fee: withdrawApplyAdminFee,
			},
		});
	};

	if (isStudentLoading || isSavingsLoading)
		return (
			<div className="p-8 text-center text-gray-500">
				Memuat data tabungan...
			</div>
		);
	if (!student)
		return (
			<div className="p-8 text-center text-red-500">Siswa tidak ditemukan.</div>
		);

	return (
		<div className="space-y-6 max-w-7xl mx-auto pb-12">
			{/* Breadcrumb */}
			<nav className="flex" aria-label="Breadcrumb">
				<ol className="flex items-center space-x-2 text-sm text-gray-500">
					<li>
						<Link
							to="/keuangan/tabungan"
							search={{} as any}
							className="hover:text-gray-900"
						>
							Tabungan
						</Link>
					</li>
					<li>
						<ChevronRight className="h-4 w-4" />
					</li>
					<li className="font-medium text-gray-900">{student.full_name}</li>
				</ol>
			</nav>

			<div className="border-b border-gray-200 pb-5 flex items-start justify-between">
				<div>
					<h2 className="text-2xl font-bold leading-7 text-gray-900 sm:truncate sm:tracking-tight flex items-center">
						Detail Tabungan: {student.full_name}
					</h2>
					<p className="mt-1 text-sm text-gray-500">
						{student.nisn ? `NISN: ${student.nisn}` : "Belum ada NISN"} &bull;{" "}
						{student.active_enrollment?.class_group?.name || "Tanpa Rombel"}
					</p>
				</div>
				<Button
					variant="secondary"
					onClick={() => setShowPrintFilter(!showPrintFilter)}
				>
					<Printer className="w-4 h-4 mr-2" />
					Cetak Laporan
				</Button>
			</div>

			{/* Print Filter */}
			{showPrintFilter && (
				<div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4">
					<div className="flex flex-wrap gap-4 items-end">
						<div>
							<label className="block text-sm font-medium text-gray-900 mb-1">
								Dari Tanggal
							</label>
							<input
								type="date"
								value={printStartDate}
								onChange={(e) => {
									setPrintStartDate(e.target.value);
									setPrintReady(false);
								}}
								className="block w-full sm:w-40 rounded-md border-0 py-1.5 px-3 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-indigo-600 sm:text-sm sm:leading-6"
							/>
						</div>
						<div>
							<label className="block text-sm font-medium text-gray-900 mb-1">
								Sampai Tanggal
							</label>
							<input
								type="date"
								value={printEndDate}
								onChange={(e) => {
									setPrintEndDate(e.target.value);
									setPrintReady(false);
								}}
								className="block w-full sm:w-40 rounded-md border-0 py-1.5 px-3 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-indigo-600 sm:text-sm sm:leading-6"
							/>
						</div>
						<Button variant="primary" onClick={handleGenerateReport}>
							Tampilkan
						</Button>
						{printReport && (
							<Button variant="secondary" onClick={handlePrint}>
								<Printer className="w-4 h-4 mr-2" /> Cetak
							</Button>
						)}
						<button
							type="button"
							onClick={handleClosePrint}
							className="text-sm text-gray-500 hover:text-gray-700 ml-auto"
						>
							Tutup
						</button>
					</div>
				</div>
			)}

			{/* Print Preview Table (visible on screen when generated, and used for print) */}
			{printReport && showPrintFilter && (
				<div className="print-report-container">
					<div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
						<div className="overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-300">
								<thead className="bg-gray-50">
									<tr>
										<th className="py-2.5 pl-6 pr-3 text-left text-xs font-semibold text-gray-900 w-10">
											No.
										</th>
										<th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-900 w-24">
											Tanggal
										</th>
										<th className="px-3 py-2.5 text-left text-xs font-semibold text-gray-900">
											Keterangan
										</th>
										<th className="px-3 py-2.5 text-right text-xs font-semibold text-gray-900">
											Debit
										</th>
										<th className="px-3 py-2.5 text-right text-xs font-semibold text-gray-900">
											Kredit
										</th>
										<th className="px-3 py-2.5 text-right text-xs font-semibold text-gray-900 pr-6">
											Saldo
										</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-gray-100 bg-white text-sm">
									{/* Saldo Awal */}
									<tr className="bg-gray-50/50">
										<td className="py-2 pl-6 pr-3" />
										<td className="px-3 py-2 text-gray-500 italic" colSpan={2}>
											Saldo Awal
										</td>
										<td className="px-3 py-2" />
										<td className="px-3 py-2" />
										<td
											className={`px-3 py-2 text-right tabular-nums font-semibold pr-6 ${printReport.saldo_awal < 0 ? "text-red-600" : ""}`}
										>
											{formatCurrency(printReport.saldo_awal)}
										</td>
									</tr>
									{printRows.map((row: TabunganSiswaRow, idx: number) => (
										<tr key={idx} className="hover:bg-gray-50">
											<td className="py-1.5 pl-6 pr-3 text-gray-500 tabular-nums">
												{idx + 1}.
											</td>
											<td className="px-3 py-1.5 tabular-nums whitespace-nowrap">
												{formatDate(row.date)}
											</td>
											<td className="px-3 py-1.5">{row.description}</td>
											<td className="px-3 py-1.5 text-right tabular-nums">
												{row.debit ? formatCurrency(row.debit) : ""}
											</td>
											<td className="px-3 py-1.5 text-right tabular-nums">
												{row.credit ? formatCurrency(row.credit) : ""}
											</td>
											<td
												className={`px-3 py-1.5 text-right tabular-nums pr-6 ${row.saldo < 0 ? "text-red-600" : ""}`}
											>
												{formatCurrency(row.saldo)}
											</td>
										</tr>
									))}
									{printRows.length === 0 && (
										<tr>
											<td
												colSpan={6}
												className="px-6 py-6 text-center text-gray-500"
											>
												Tidak ada transaksi pada periode ini.
											</td>
										</tr>
									)}
									{/* Total */}
									{printRows.length > 0 && (
										<tr className="bg-gray-50 border-t-2 border-gray-300 font-semibold">
											<td className="py-2.5 pl-6 pr-3" />
											<td className="px-3 py-2.5" colSpan={2}>
												Total
											</td>
											<td className="px-3 py-2.5 text-right tabular-nums">
												{formatCurrency(printReport.total_debit)}
											</td>
											<td className="px-3 py-2.5 text-right tabular-nums">
												{formatCurrency(printReport.total_credit)}
											</td>
											<td className="px-3 py-2.5" />
										</tr>
									)}
									{/* Saldo Akhir */}
									<tr className="bg-gray-100 border-t font-bold">
										<td className="py-2.5 pl-6 pr-3" />
										<td className="px-3 py-2.5" colSpan={2}>
											Saldo Akhir
										</td>
										<td className="px-3 py-2.5" />
										<td className="px-3 py-2.5" />
										<td
											className={`px-3 py-2.5 text-right tabular-nums pr-6 ${printReport.saldo_akhir < 0 ? "text-red-600" : ""}`}
										>
											{formatCurrency(printReport.saldo_akhir)}
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>

					{/* Print footer */}
				</div>
			)}

			{isPrintLoading && showPrintFilter && (
				<div className="animate-pulse h-48 bg-gray-200 rounded-xl" />
			)}

			<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
				{/* Tabungan Umum */}
				<div className="overflow-hidden rounded-lg bg-white shadow ring-1 ring-gray-900/5">
					<div className="p-6">
						<div className="flex items-center">
							<div className="flex-shrink-0">
								<Banknote
									className="h-8 w-8 text-indigo-500"
									aria-hidden="true"
								/>
							</div>
							<div className="ml-5 w-0 flex-1">
								<dl>
									<dt className="text-sm font-medium text-gray-500 truncate">
										Saldo Tabungan Umum
									</dt>
									<dd>
										<div className="text-2xl font-bold text-gray-900">
											{formatCurrency(savings?.general?.balance || 0)}
										</div>
									</dd>
								</dl>
							</div>
						</div>
						<div className="mt-6">
							<Button
								variant="primary"
								className="w-full justify-center"
								onClick={() => setIsWithdrawOpen(true)}
								disabled={Number(savings?.general?.balance) <= 0}
							>
								Tarik Saldo
							</Button>
						</div>
					</div>
				</div>

				{/* Tabungan Wajib */}
				<div className="overflow-hidden rounded-lg bg-white shadow ring-1 ring-gray-900/5 bg-slate-50">
					<div className="p-6">
						<div className="flex items-center">
							<div className="flex-shrink-0">
								<Banknote
									className="h-8 w-8 text-amber-500"
									aria-hidden="true"
								/>
							</div>
							<div className="ml-5 w-0 flex-1">
								<dl>
									<dt className="text-sm font-medium text-gray-500 truncate">
										Saldo Tabungan Wajib
									</dt>
									<dd>
										<div className="text-2xl font-bold text-gray-900">
											{formatCurrency(savings?.mandatory?.balance || 0)}
										</div>
									</dd>
								</dl>
							</div>
						</div>
						<div className="mt-6 flex items-center justify-center text-sm text-gray-500 h-[38px]">
							(Estimasi Pencairan Otomatis Saat Lulus)
						</div>
					</div>
				</div>
			</div>

			{/* Tabel Saldo Berjalan */}
			<div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden mt-8">
				{isReportLoading ? (
					<div className="p-8 text-center text-gray-500">
						Memuat data saldo berjalan...
					</div>
				) : (
					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-300">
							<thead className="bg-gray-50">
								<tr>
									<th
										scope="col"
										className="py-3 pl-4 pr-3 text-left text-xs font-semibold text-gray-900 sm:pl-6 w-12"
									>
										No.
									</th>
									<th
										scope="col"
										className="px-3 py-3 text-left text-xs font-semibold text-gray-900 w-28"
									>
										Tanggal
									</th>
									<th
										scope="col"
										className="px-3 py-3 text-left text-xs font-semibold text-gray-900"
									>
										Keterangan
									</th>
									<th
										scope="col"
										className="px-3 py-3 text-right text-xs font-semibold text-gray-900 w-36"
									>
										Setoran
									</th>
									<th
										scope="col"
										className="px-3 py-3 text-right text-xs font-semibold text-gray-900 w-36"
									>
										Penarikan
									</th>
									<th
										scope="col"
										className="px-3 py-3 text-right text-xs font-semibold text-gray-900 pr-6 w-36"
									>
										Saldo
									</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-gray-200 bg-white">
								{/* Saldo Akhir — posisi teratas karena daftar diurutkan terbaru dulu */}
								{report && (
									<tr className="bg-gray-100 font-bold">
										<td className="py-2.5 pl-4 pr-3 sm:pl-6" />
										<td className="px-3 py-2.5 text-sm" colSpan={2}>
											Saldo Akhir
										</td>
										<td className="px-3 py-2.5" />
										<td className="px-3 py-2.5" />
										<td className="py-2.5 pr-6 text-right text-sm tabular-nums">
											{formatCurrency(report.saldo_akhir)}
										</td>
									</tr>
								)}

								{/* Total */}
								{reportRows.length > 0 && report && (
									<tr className="bg-gray-50 border-b-2 border-gray-300 font-semibold">
										<td className="py-2.5 pl-4 pr-3 sm:pl-6" />
										<td className="px-3 py-2.5 text-sm" colSpan={2}>
											Total Mutasi
										</td>
										<td className="px-3 py-2.5 text-sm text-right tabular-nums text-green-700">
											{formatCurrency(report.total_debit)}
										</td>
										<td className="px-3 py-2.5 text-sm text-right tabular-nums text-rose-700">
											{formatCurrency(report.total_credit)}
										</td>
										<td className="px-3 py-2.5" />
									</tr>
								)}

								{reportRows.length === 0 && report ? (
									<tr>
										<td
											colSpan={6}
											className="px-3 py-12 text-center text-sm text-gray-500"
										>
											Belum ada mutasi tabungan.
										</td>
									</tr>
								) : (
									displayRows.map((row: TabunganSiswaRow, idx: number) => (
										<tr key={idx} className="hover:bg-gray-50">
											<td className="whitespace-nowrap py-2 pl-4 pr-3 text-sm text-gray-500 tabular-nums sm:pl-6">
												{idx + 1}.
											</td>
											<td className="whitespace-nowrap px-3 py-2 text-sm text-gray-900 tabular-nums">
												{formatDate(row.date)}
											</td>
											<td className="px-3 py-2 text-sm text-gray-700">
												{row.description}
											</td>
											<td className="whitespace-nowrap px-3 py-2 text-sm text-right tabular-nums text-green-700">
												{row.debit ? formatCurrency(row.debit) : ""}
											</td>
											<td className="whitespace-nowrap px-3 py-2 text-sm text-right tabular-nums text-rose-700">
												{row.credit ? formatCurrency(row.credit) : ""}
											</td>
											<td className="whitespace-nowrap px-3 py-2 text-sm text-right tabular-nums font-semibold pr-6">
												{formatCurrency(row.saldo)}
											</td>
										</tr>
									))
								)}

								{/* Saldo Awal — dasar perhitungan, ditampilkan di bawah */}
								{report && (
									<tr className="bg-gray-50/50">
										<td className="py-2.5 pl-4 pr-3 sm:pl-6" />
										<td
											className="px-3 py-2.5 text-sm text-gray-500 italic"
											colSpan={2}
										>
											Saldo Awal
										</td>
										<td className="px-3 py-2.5" />
										<td className="px-3 py-2.5" />
										<td className="py-2.5 pr-6 text-right text-sm font-semibold tabular-nums">
											{formatCurrency(report.saldo_awal)}
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</div>
				)}
			</div>

			<SlideOver
				isOpen={isWithdrawOpen}
				onClose={handleCloseWithdraw}
				title="Tarik Saldo Tabungan"
			>
				<form
					onSubmit={handleWithdraw}
					className="flex h-full flex-col bg-white"
				>
					<div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 space-y-6">
						<div className="bg-indigo-50 p-4 rounded-lg flex justify-between items-center">
							<div>
								<p className="text-sm font-medium text-indigo-900">
									Saldo Tersedia
								</p>
								<p className="text-2xl font-bold text-indigo-700">
									{formatCurrency(savings?.general?.balance || 0)}
								</p>
							</div>
						</div>

						<FormField
							id="withdrawAmount"
							type="number"
							label="Nominal Penarikan (Rp)"
							value={withdrawAmount}
							onChange={(e: any) => setWithdrawAmount(e.target.value)}
							required
							min="1"
							max={savings?.general?.balance || 0}
						/>

						<FormField
							id="withdrawNotes"
							label="Keterangan (Opsional)"
							value={withdrawNotes}
							onChange={(e: any) => setWithdrawNotes(e.target.value)}
							placeholder="Contoh: Diambil oleh Ibunda siswa"
						/>

						<label className="flex items-center gap-3 px-1 cursor-pointer">
							<input
								type="checkbox"
								checked={withdrawApplyAdminFee}
								onChange={(e) => setWithdrawApplyAdminFee(e.target.checked)}
								className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-600"
							/>
							<span className="text-sm text-gray-700">Kenakan biaya admin</span>
						</label>

						<div className="text-sm text-gray-500 bg-gray-50 p-3 rounded border border-gray-200">
							<p>
								Penarikan ini hanya memotong <strong>Tabungan Umum</strong>.
								Tabungan Wajib (Berlian) tidak dapat ditarik secara manual di
								halaman ini.
							</p>
						</div>
					</div>
					<div className="flex-shrink-0 border-t border-gray-200 px-4 py-5 sm:px-6 flex justify-end gap-3">
						<Button
							type="button"
							variant="secondary"
							onClick={handleCloseWithdraw}
						>
							Batal
						</Button>
						<Button
							type="submit"
							variant="primary"
							disabled={
								withdrawGuard.current ||
								withdrawMutation.isPending ||
								!withdrawAmount ||
								Number(withdrawAmount) > (savings?.general?.balance || 0)
							}
						>
							Proses Penarikan
						</Button>
					</div>
				</form>
			</SlideOver>
		</div>
	);
}
