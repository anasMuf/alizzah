import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useAtom } from "jotai";
import {
	CalendarDays,
	ChevronRight,
	Edit2,
	Plus,
	Printer,
	Trash2,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
	useGetV1FeeConfigs,
	useGetV1FeeConfigsIdItems,
} from "#/api/endpoints/fee-configs/fee-configs";
import { usePutV1InvoicesIdItemsItemIdQuantity } from "#/api/endpoints/invoices/invoice-quantity";
import {
	useDeleteV1InvoicesId,
	useDeleteV1InvoicesIdItemsItemId,
	useGetV1InvoicesId,
	useGetV1InvoicesIdInstallments,
	usePostV1InvoicesIdInstallments,
	usePostV1InvoicesIdItems,
	usePutV1InvoicesId,
	usePutV1InvoicesIdItemsItemId,
} from "#/api/endpoints/invoices/invoices";
import {
	Badge,
	Button,
	ConfirmDialog,
	FormField,
	SlideOver,
	useToast,
} from "#/components/ui";
import { invoiceTypeLabel } from "#/features/keuangan/invoice-labels";
import {
	canDeleteManualInvoice,
	isManualInvoiceType,
} from "#/features/keuangan/manual-invoice";
import {
	buildSuratAddressHtml,
	buildSuratClosingHtml,
	buildSuratGreetingHtml,
} from "#/features/keuangan/surat-tagihan";
import { useProducts } from "#/features/koperasi/barang/api";
import { academicYearAtom } from "../../../../store/global";
import {
	formatCurrency,
	formatDate,
	formatMonthYear,
} from "../../../../utils/format";
import { openPrintWindow } from "../../../../utils/print";

export const Route = createFileRoute("/_authenticated/keuangan/tagihan/$id")({
	component: DetailTagihanPage,
	// Filter daftar dibawa saat kembali / navigasi, agar tidak reset.
	validateSearch: (
		search: Record<string, unknown>,
	): {
		search?: string;
		type?: string;
		status?: string;
		class_group_id?: number;
		month?: number;
		page?: number;
	} => {
		const asNum = (v: unknown) =>
			typeof v === "number"
				? v
				: typeof v === "string" && v !== ""
					? Number(v)
					: undefined;
		return {
			search: typeof search.search === "string" ? search.search : undefined,
			type: typeof search.type === "string" ? search.type : undefined,
			status: typeof search.status === "string" ? search.status : undefined,
			class_group_id: asNum(search.class_group_id),
			month: asNum(search.month),
			page: (typeof search.page === "number"
				? search.page
				: typeof search.page === "string"
					? Number.parseInt(search.page, 10) || 1
					: undefined) as number | undefined,
		};
	},
});

function DetailTagihanPage() {
	const { id } = Route.useParams();
	const search = Route.useSearch();
	const queryClient = useQueryClient();
	const { addToast } = useToast();
	const navigate = useNavigate();
	const [activeAy] = useAtom(academicYearAtom);

	const { data: invoiceResp, isLoading } = useGetV1InvoicesId(Number(id));
	const invoice = (invoiceResp?.data as any)?.data;

	const isRegistration = invoice?.type === "registration";
	const { data: installmentsResp } = useGetV1InvoicesIdInstallments(
		Number(id),
		{
			query: { enabled: !!invoice && isRegistration },
		},
	);
	const installments = (installmentsResp?.data as any)?.data || [];

	const [isAddItemOpen, setIsAddItemOpen] = useState(false);
	const [editingItem, setEditingItem] = useState<any>(null);
	const [deletingItem, setDeletingItem] = useState<any>(null);

	// Aksi di level tagihan — hanya untuk tagihan manual (arrears/manual).
	const [isEditInvoiceOpen, setIsEditInvoiceOpen] = useState(false);
	const [editNotes, setEditNotes] = useState("");
	const [editDueDate, setEditDueDate] = useState("");
	const [isDeleteInvoiceOpen, setIsDeleteInvoiceOpen] = useState(false);

	// Installments Management
	const [isInstallmentOpen, setIsInstallmentOpen] = useState(false);
	const [installmentItems, setInstallmentItems] = useState<
		{
			amount: number;
			due_date: string;
			installment_number: number;
			notes: string;
		}[]
	>([]);

	// Item Form State
	const [itemName, setItemName] = useState("");
	const [itemAmount, setItemAmount] = useState("");
	const [itemCategory, setItemCategory] = useState("incidental");
	// F08-3: rincian item ditampilkan datar — tiap item berdiri sendiri.
	// Collapse dihapus karena registration & initial sekarang hanya 1 item summary.
	const [selectedFeeItemId, setSelectedFeeItemId] = useState<string>("");
	const [selectedFeeItem, setSelectedFeeItem] = useState<any>(null);
	const [unitQuantity, setUnitQuantity] = useState("");
	const [selectedVariantId, setSelectedVariantId] = useState<
		number | undefined
	>(undefined);
	const { data: products } = useProducts();

	// Sync guard — mencegah double-submit dalam <1ms sebelum isPending mutation berubah
	const saveGuard = useRef(false);
	const installmentGuard = useRef(false);
	const invoiceActionGuard = useRef(false);

	// Fetch fee config and items for dropdown
	const { data: feeConfigsResp } = useGetV1FeeConfigs();
	const feeConfigs = (feeConfigsResp?.data as any)?.data || [];
	const activeFeeConfig = feeConfigs.find(
		(fc: any) => fc.academic_year?.id === activeAy?.id,
	);
	const feeConfigId = activeFeeConfig?.id;

	const { data: feeItemsResp } = useGetV1FeeConfigsIdItems(
		feeConfigId || 0,
		undefined,
		{ query: { enabled: !!feeConfigId } },
	);
	const allFeeItems: any[] = (feeItemsResp?.data as any)?.data || [];

	// Mapping tipe tagihan → kategori tarif yang relevan
	const invoiceTypeCategories: Record<string, string[]> = {
		initial: ["initial"],
		daycare_initial: ["daycare"],
		registration: ["registration"],
		monthly: [
			"monthly_spp",
			"monthly_infaq",
			"calisan",
			"pasta",
			"ekskul",
			"savings_mandatory",
		],
		graduation: ["graduation"],
	};

	// Filter fee items berdasarkan profil siswa (level + gender) dan tipe tagihan
	const filteredFeeItems = useMemo(() => {
		if (!invoice || !allFeeItems.length) return [];

		const studentLevel = invoice.student?.active_enrollment?.class_group?.level;
		const studentGender = invoice.student?.gender;
		const allowedCategories = invoiceTypeCategories[invoice.type] || [];

		return allFeeItems.filter((item: any) => {
			const categoryMatch = allowedCategories.includes(item.category);
			const levelMatch = item.level === "all" || item.level === studentLevel;
			const genderMatch =
				item.gender === "all" || item.gender === studentGender;
			return categoryMatch && levelMatch && genderMatch;
		});
	}, [allFeeItems, invoice, invoiceTypeCategories]);

	// Group filtered items by category for dropdown
	const feeItemsByCategory = useMemo(() => {
		const grouped: Record<string, any[]> = {};
		filteredFeeItems.forEach((item: any) => {
			const cat = item.category || "other";
			if (!grouped[cat]) grouped[cat] = [];
			grouped[cat].push(item);
		});
		return grouped;
	}, [filteredFeeItems]);

	// Auto-hitung total untuk item per_day / per_monday
	const calculatedAmount = useMemo(() => {
		if (!selectedFeeItem) return 0;
		if (
			selectedFeeItem.unit === "per_day" ||
			selectedFeeItem.unit === "per_monday"
		) {
			return selectedFeeItem.amount * (Number(unitQuantity) || 0);
		}
		return selectedFeeItem.amount;
	}, [selectedFeeItem, unitQuantity]);

	// Validasi tombol submit
	const canSubmit = useMemo(() => {
		if (editingItem) {
			// Item berbasis kuantitas: validasi unitQuantity
			if (editingItem.quantity != null && editingItem.unit_price != null) {
				const value = Number(unitQuantity);
				const isFacility = editingItem.category === "facility";
				return (
					unitQuantity.trim() !== "" &&
					Number.isInteger(value) &&
					value >= (isFacility ? 0 : 1) &&
					value <= 31
				);
			}
			// Item flat: validasi nama dan nominal. Baris penyesuaian boleh negatif.
			const isAdjustment = editingItem.category === "adjustment";
			return (
				!!itemName &&
				(isAdjustment ? Number(itemAmount) !== 0 : Number(itemAmount) > 0)
			);
		}
		if (!selectedFeeItemId) return false;
		if (selectedFeeItemId === "custom") {
			const isAdjustment = itemCategory === "adjustment";
			return (
				!!itemName &&
				(isAdjustment ? Number(itemAmount) !== 0 : Number(itemAmount) > 0)
			);
		}
		if (
			selectedFeeItem?.unit === "per_day" ||
			selectedFeeItem?.unit === "per_monday"
		) {
			return Number(unitQuantity) > 0;
		}
		return true;
	}, [
		selectedFeeItemId,
		selectedFeeItem,
		itemName,
		itemAmount,
		itemCategory,
		unitQuantity,
		editingItem,
	]);

	// Menyegarkan data yang terdampak perubahan nominal tagihan. Key detail siswa
	// bersifat per-id (`/v1/students/:id`), sehingga `["/v1/students"]` saja tidak
	// menjangkau kartu Total Tunggakan di halaman siswa.
	const invalidateInvoiceAndStudent = () => {
		queryClient.invalidateQueries({ queryKey: [`/v1/invoices/${id}`] });
		queryClient.invalidateQueries({ queryKey: ["/v1/invoices"] });
		const studentId = invoice?.student?.id;
		if (studentId) {
			queryClient.invalidateQueries({
				queryKey: [`/v1/students/${studentId}`],
			});
			queryClient.invalidateQueries({
				queryKey: [`/v1/students/${studentId}/invoices`],
			});
		}
	};

	const addItemMutation = usePostV1InvoicesIdItems({
		mutation: {
			onSuccess: () => {
				saveGuard.current = false;
				addToast({
					variant: "success",
					title: "Berhasil",
					message: "Item berhasil ditambahkan.",
				});
				invalidateInvoiceAndStudent();
				setIsAddItemOpen(false);
			},
			onError: (err: any) => {
				saveGuard.current = false;
				addToast({
					variant: "error",
					title: "Gagal",
					message: err.message || "Gagal menambahkan item.",
				});
			},
		},
	});

	const editItemMutation = usePutV1InvoicesIdItemsItemId({
		mutation: {
			onSuccess: () => {
				saveGuard.current = false;
				addToast({
					variant: "success",
					title: "Berhasil",
					message: "Item berhasil diubah.",
				});
				invalidateInvoiceAndStudent();
				setEditingItem(null);
			},
			onError: (err: any) => {
				saveGuard.current = false;
				addToast({
					variant: "error",
					title: "Gagal",
					message: err.message || "Gagal mengubah item.",
				});
			},
		},
	});

	const deleteItemMutation = useDeleteV1InvoicesIdItemsItemId({
		mutation: {
			onSuccess: () => {
				addToast({
					variant: "success",
					title: "Berhasil",
					message: "Item berhasil dihapus.",
				});
				invalidateInvoiceAndStudent();
				setDeletingItem(null);
			},
			onError: (err: any) => {
				addToast({
					variant: "error",
					title: "Gagal",
					message: err.message || "Gagal menghapus item.",
				});
			},
		},
	});

	const quantityMutation = usePutV1InvoicesIdItemsItemIdQuantity({
		mutation: {
			onSuccess: (response) => {
				const skipped = response.data.data.skipped;
				addToast({
					variant: "success",
					title: "Berhasil",
					message: skipped
						? "0 hari tersimpan — tagihan fasilitas bulan ini di-skip."
						: "Jumlah hari/Senin berhasil diubah.",
				});
				invalidateInvoiceAndStudent();
				setEditingItem(null);
			},
			onError: (err: any) => {
				addToast({
					variant: "error",
					title: "Gagal",
					message: err.message || "Gagal mengubah jumlah.",
				});
			},
		},
	});

	const installmentsMutation = usePostV1InvoicesIdInstallments({
		mutation: {
			onSuccess: () => {
				installmentGuard.current = false;
				addToast({
					variant: "success",
					title: "Berhasil",
					message: "Jadwal cicilan berhasil disimpan.",
				});
				queryClient.invalidateQueries({
					queryKey: [`/v1/invoices/${id}/installments`],
				});
				setIsInstallmentOpen(false);
			},
			onError: (err: any) => {
				installmentGuard.current = false;
				addToast({
					variant: "error",
					title: "Gagal",
					message: err.message || "Gagal menyimpan cicilan.",
				});
			},
		},
	});

	const categoryLabels: Record<string, string> = {
		monthly_spp: "SPP Bulanan",
		monthly_infaq: "Infaq Harian",
		initial: "Biaya Awal",
		registration: "Registrasi Tahunan",
		pasta: "PASTA",
		calisan: "CALISAN",
		ekskul: "Ekskul",
		savings_mandatory: "Tabungan Wajib",
		daycare: "Daycare",
		graduation: "Wisuda",
		incidental: "Insidental / Tambahan",
	};

	const handleOpenAddItem = () => {
		setItemName("");
		setItemAmount("");
		setItemCategory("incidental");
		setSelectedFeeItemId("");
		setSelectedFeeItem(null);
		setUnitQuantity("");
		setIsAddItemOpen(true);
	};

	const handleFeeItemSelect = (feeItemIdStr: string) => {
		setSelectedFeeItemId(feeItemIdStr);
		setUnitQuantity("");

		if (feeItemIdStr === "custom") {
			setSelectedFeeItem(null);
			setItemName("");
			setItemAmount("");
			setItemCategory("incidental");
			return;
		}

		if (feeItemIdStr === "") {
			setSelectedFeeItem(null);
			setItemName("");
			setItemAmount("");
			return;
		}

		const feeItem = filteredFeeItems.find(
			(fi: any) => fi.id.toString() === feeItemIdStr,
		);
		if (feeItem) {
			setSelectedFeeItem(feeItem);
			setItemCategory(feeItem.category || "incidental");
			setItemName(feeItem.name);

			if (feeItem.unit === "fixed") {
				setItemAmount(feeItem.amount.toString());
			} else {
				// per_day / per_monday: nominal dihitung dari calculatedAmount
				setItemAmount("");
			}
		}
	};

	const handleOpenEditItem = (item: any) => {
		if (Number(item.paid_amount) > 0) return;
		setItemName(item.name);
		setItemAmount(item.amount.toString());
		setItemCategory(item.category || "incidental");
		setSelectedVariantId(item.koperasi_variant_id);
		// Pre-fill quantity for per_day/per_monday items
		if (item.quantity != null) {
			setUnitQuantity(item.quantity.toString());
		} else {
			setUnitQuantity("");
		}
		setEditingItem(item);
	};

	const handleSaveItem = (e: React.FormEvent) => {
		e.preventDefault();
		if (saveGuard.current) return;
		saveGuard.current = true;
		if (editingItem) {
			// Jika item punya quantity (per_day/per_monday), gunakan endpoint quantity
			if (editingItem.quantity != null && editingItem.unit_price != null) {
				quantityMutation.mutate({
					invoiceId: Number(id),
					itemId: editingItem.id,
					data: { quantity: Number(unitQuantity) },
				});
			} else {
				editItemMutation.mutate({
					id: Number(id),
					itemId: editingItem.id,
					data: {
						name: itemName,
						amount: Number(itemAmount),
						koperasi_variant_id: selectedVariantId,
					},
				});
			}
		} else {
			let finalName = itemName;
			let finalAmount = Number(itemAmount);

			if (selectedFeeItem) {
				if (selectedFeeItem.unit === "per_day") {
					finalName = `${selectedFeeItem.name} (${unitQuantity} hari)`;
					finalAmount = calculatedAmount;
				} else if (selectedFeeItem.unit === "per_monday") {
					finalName = `${selectedFeeItem.name} (${unitQuantity} Senin)`;
					finalAmount = calculatedAmount;
				}
			}

			addItemMutation.mutate({
				id: Number(id),
				data: {
					name: finalName,
					amount: finalAmount,
					category: itemCategory,
				},
			});
		}
	};

	const handleOpenInstallments = () => {
		if (installments.length > 0) {
			setInstallmentItems(
				installments.map((i: any) => ({
					amount: Number(i.amount),
					due_date: i.due_date.split("T")[0],
					installment_number: i.installment_number,
					notes: i.notes || "",
				})),
			);
		} else {
			setInstallmentItems([
				{ amount: 0, due_date: "", installment_number: 1, notes: "" },
			]);
		}
		setIsInstallmentOpen(true);
	};

	const handleSaveInstallments = (e: React.FormEvent) => {
		e.preventDefault();
		if (installmentGuard.current) return;
		installmentGuard.current = true;
		const totalInst = installmentItems.reduce(
			(acc, curr) => acc + Number(curr.amount),
			0,
		);
		const invoiceTotal = Number(invoice.total_amount);

		if (totalInst !== invoiceTotal) {
			addToast({
				variant: "error",
				title: "Validasi Gagal",
				message: `Total cicilan (${formatCurrency(totalInst)}) harus sama dengan total tagihan (${formatCurrency(invoiceTotal)}).`,
			});
			return;
		}

		installmentsMutation.mutate({
			id: Number(id),
			data: {
				installments: installmentItems.map((i) => ({
					...i,
					amount: Number(i.amount),
					due_date: `${i.due_date}T00:00:00Z`,
				})),
			},
		});
	};

	// Aksi level tagihan (khusus tagihan manual)
	const updateInvoiceMutation = usePutV1InvoicesId({
		mutation: {
			onSuccess: () => {
				invoiceActionGuard.current = false;
				addToast({
					variant: "success",
					title: "Berhasil",
					message: "Keterangan tagihan berhasil diperbarui.",
				});
				invalidateInvoiceAndStudent();
				setIsEditInvoiceOpen(false);
			},
			onError: (err: any) => {
				invoiceActionGuard.current = false;
				addToast({
					variant: "error",
					title: "Gagal",
					message: err.message || "Gagal memperbarui keterangan tagihan.",
				});
			},
		},
	});

	const deleteInvoiceMutation = useDeleteV1InvoicesId({
		mutation: {
			onSuccess: () => {
				invoiceActionGuard.current = false;
				addToast({
					variant: "success",
					title: "Berhasil",
					message: "Tagihan berhasil dihapus.",
				});
				invalidateInvoiceAndStudent();
				navigate({ to: "/keuangan/tagihan", search });
			},
			onError: (err: any) => {
				invoiceActionGuard.current = false;
				addToast({
					variant: "error",
					title: "Gagal",
					message: err.message || "Gagal menghapus tagihan.",
				});
			},
		},
	});

	if (isLoading)
		return (
			<div className="p-8 text-center text-gray-500">
				Memuat detail tagihan...
			</div>
		);
	if (!invoice)
		return (
			<div className="p-8 text-center text-red-500">
				Tagihan tidak ditemukan.
			</div>
		);

	const isManualInvoice = isManualInvoiceType(invoice.type);
	const canDeleteInvoice = canDeleteManualInvoice(
		invoice.type,
		Number(invoice.paid_amount),
	);

	const handleOpenEditInvoice = () => {
		setEditNotes(invoice.notes ?? "");
		setEditDueDate((invoice.due_date || "").split("T")[0]);
		setIsEditInvoiceOpen(true);
	};

	const handleSaveEditInvoice = (e: React.FormEvent) => {
		e.preventDefault();
		if (invoiceActionGuard.current || updateInvoiceMutation.isPending) return;
		invoiceActionGuard.current = true;
		updateInvoiceMutation.mutate({
			id: Number(id),
			data: { notes: editNotes, due_date: editDueDate },
		});
	};

	const totalAmount = Number(invoice.total_amount);
	const paidAmount = Number(invoice.paid_amount);
	const sisa = Math.max(0, totalAmount - paidAmount);
	// Kelebihan bayar = pembayaran (termasuk pada paket lama) melebihi total setelah penyesuaian.
	const kelebihan = Math.max(0, paidAmount - totalAmount);

	const renderItemRow = (item: any) => {
		const itemTotal = Number(item.amount);
		const itemPaid = Number(item.paid_amount);
		const itemSisa = itemTotal - itemPaid;
		const isPaid = item.status === "paid";
		const isPartial = item.status === "partial";
		const hasQuantity = item.quantity != null && item.unit_price != null;
		const unitLabel = item.category === "savings_mandatory" ? "Senin" : "hari";

		return (
			<li key={item.id} className="p-4 sm:px-6 hover:bg-gray-50">
				<div className="flex justify-between items-start">
					<div className="flex-1">
						<div className="flex items-center gap-2">
							<h4 className="text-sm font-medium text-gray-900">{item.name}</h4>
							{isPaid ? (
								<Badge variant="success">Lunas</Badge>
							) : isPartial ? (
								<Badge variant="warning">
									Sisa: {formatCurrency(itemSisa)}
								</Badge>
							) : (
								<Badge variant="danger">Belum Lunas</Badge>
							)}
						</div>
						{item.category === "incidental" && (
							<p className="text-xs text-gray-500 mt-1">
								Tagihan Tambahan/Insidental
							</p>
						)}
						{item.category === "adjustment" && (
							<p className="text-xs text-emerald-600 mt-1">
								Penyesuaian / kelebihan bayar — bukan tagihan baru
							</p>
						)}
						{item.notes && (
							<p className="text-xs text-amber-700 mt-1">{item.notes}</p>
						)}
						{hasQuantity && (
							<div className="mt-1.5">
								<span className="text-xs text-gray-500">
									{item.quantity} {unitLabel} &times;{" "}
									{formatCurrency(item.unit_price)}
								</span>
							</div>
						)}
					</div>
					<div className="text-right ml-4">
						<div className="text-sm font-semibold text-gray-900">
							{formatCurrency(itemTotal)}
						</div>
						{(!isPaid || item.category === "adjustment") && (
							<div className="mt-2 flex gap-2 justify-end">
								{itemPaid === 0 && (
									<button
										type="button"
										className="text-xs flex items-center font-medium text-indigo-600 hover:text-indigo-800"
										onClick={() => handleOpenEditItem(item)}
									>
										<Edit2 className="w-3 h-3 mr-1" /> Edit
									</button>
								)}
								{itemPaid === 0 && !item.is_mandatory && (
									<button
										type="button"
										className="text-xs flex items-center font-medium text-rose-600 hover:text-rose-800"
										onClick={() => setDeletingItem(item)}
									>
										<Trash2 className="w-3 h-3 mr-1" /> Hapus
									</button>
								)}
							</div>
						)}
					</div>
				</div>
			</li>
		);
	};

	const translateType = (type: string) => invoiceTypeLabel(type);

	const getStatusText = (status: string) => {
		if (status === "paid")
			return (
				<span className="text-green-700 bg-green-50 px-2 py-1 rounded font-bold uppercase">
					Lunas
				</span>
			);
		if (status === "partial")
			return (
				<span className="text-amber-700 bg-amber-50 px-2 py-1 rounded font-bold uppercase">
					⚠ Sebagian Dibayar
				</span>
			);
		return (
			<span className="text-red-700 bg-red-50 px-2 py-1 rounded font-bold uppercase">
				Belum Lunas
			</span>
		);
	};

	const periodeStr =
		invoice.month && invoice.year
			? formatMonthYear(invoice.month, invoice.year)
			: invoice.academic_year?.name;

	const handlePrint = () => {
		const itemRows =
			invoice.items
				?.map(
					(item: any, idx: number) => `
				<tr>
					<td>${idx + 1}</td>
					<td>${item.name}</td>
					<td class="text-right">${formatCurrency(Number(item.amount))}</td>
					<td class="text-right">${formatCurrency(Number(item.paid_amount))}</td>
					<td class="text-right">${formatCurrency(Number(item.amount) - Number(item.paid_amount))}</td>
				</tr>`,
				)
				.join("") || "";

		const statusText =
			invoice.status === "paid"
				? "Lunas"
				: invoice.status === "partial"
					? "Sebagian Dibayar"
					: "Belum Lunas";

		const hasOutstanding = sisa > 0;
		const classGroup = invoice.student?.active_enrollment?.class_group;
		const rombel = `${classGroup?.name || "-"}${classGroup?.level ? ` (${classGroup.level})` : ""}`;

		const content = `
		${buildSuratGreetingHtml({
			studentName: invoice.student?.full_name || "-",
			hasOutstanding,
		})}

		<table class="mb-4">
			<thead>
				<tr>
					<th>Tahun Ajaran</th>
					<th>Periode</th>
					<th>Status</th>
					<th>No. Tagihan</th>
				</tr>
			</thead>
			<tbody>
				<tr>
					<td>${invoice.academic_year?.name || "-"}</td>
					<td>${periodeStr || "-"}</td>
					<td>${statusText}</td>
					<td class="font-mono">#${invoice.id}</td>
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
					<td class="text-lg font-bold">${formatCurrency(totalAmount)}</td>
					<td class="text-lg font-bold">${formatCurrency(paidAmount)}</td>
					<td class="text-lg font-bold text-amber">${formatCurrency(sisa)}</td>
				</tr>
			</tbody>
		</table>

		<h3 class="text-sm font-bold uppercase letter-spacing mb-2">Rincian Item Tagihan</h3>
		<table>
			<thead>
				<tr>
					<th>No</th>
					<th>Item</th>
					<th class="text-right">Nominal</th>
					<th class="text-right">Dibayar</th>
					<th class="text-right">Sisa</th>
				</tr>
			</thead>
			<tbody>
				${itemRows}
			</tbody>
			<tfoot>
				<tr class="border-t-foot">
					<td colspan="2" class="text-right">Total</td>
					<td class="text-right">${formatCurrency(totalAmount)}</td>
					<td class="text-right">${formatCurrency(paidAmount)}</td>
					<td class="text-right">${formatCurrency(sisa)}</td>
				</tr>
			</tfoot>
		</table>
		${hasOutstanding ? buildSuratClosingHtml() : ""}`;

		openPrintWindow(content, {
			title: `Tagihan #${invoice.id} — ${invoice.student?.full_name}`,
			subtitle: "Detail Tagihan Siswa",
			addressHtml: buildSuratAddressHtml({
				studentName: invoice.student?.full_name || "-",
				rombel,
				jenisTagihan: translateType(invoice.type),
				academicYear: invoice.academic_year?.name,
			}),
		});
	};

	return (
		<div className="space-y-6 max-w-7xl mx-auto pb-12">
			{/* Breadcrumb */}
			<nav className="flex" aria-label="Breadcrumb">
				<ol className="flex items-center space-x-2 text-sm text-gray-500">
					<li>
						<Link
							to="/keuangan/tagihan"
							search={search}
							className="hover:text-gray-900"
						>
							Tagihan
						</Link>
					</li>
					<li>
						<ChevronRight className="h-4 w-4" />
					</li>
					<li>
						<Link
							to="/keuangan/tagihan/siswa/$id"
							params={{ id: invoice.student?.id.toString() }}
							className="hover:text-gray-900"
						>
							{invoice.student?.full_name}
						</Link>
					</li>
					<li>
						<ChevronRight className="h-4 w-4" />
					</li>
					<li className="font-medium text-gray-900">Detail #{invoice.id}</li>
				</ol>
			</nav>

			<div className="border-b border-gray-200 pb-5">
				<h2 className="text-2xl font-bold leading-7 text-gray-900 sm:truncate sm:tracking-tight">
					Tagihan {translateType(invoice.type)} &mdash; {periodeStr}
				</h2>
				<p className="mt-1 text-sm text-gray-500">
					Siswa:{" "}
					<span className="font-semibold text-gray-900">
						{invoice.student?.full_name}
					</span>{" "}
					&bull;{" "}
					{invoice.student?.active_enrollment?.class_group?.name ||
						"Tanpa Rombel"}
				</p>
			</div>

			{/* Summary Box */}
			<div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 mb-6">
				<div>
					<div className="text-sm text-gray-500 mb-1">Status Pembayaran</div>
					<div className="text-xl">{getStatusText(invoice.status)}</div>

					<div
						className={`mt-4 grid grid-cols-1 ${kelebihan > 0 ? "sm:grid-cols-4" : "sm:grid-cols-3"} gap-x-8 gap-y-2`}
					>
						<div>
							<div className="text-sm text-gray-500">Total Tagihan</div>
							<div className="text-lg font-semibold text-gray-900">
								{formatCurrency(totalAmount)}
							</div>
						</div>
						<div>
							<div className="text-sm text-gray-500">Sudah Dibayar</div>
							<div className="text-lg font-semibold text-gray-900">
								{formatCurrency(paidAmount)}
							</div>
						</div>
						<div>
							<div className="text-sm font-medium text-amber-600">
								Sisa Tunggakan
							</div>
							<div className="text-lg font-bold text-amber-600">
								{formatCurrency(sisa)}
							</div>
						</div>
						{kelebihan > 0 && (
							<div>
								<div className="text-sm font-medium text-emerald-600">
									Kelebihan Bayar
								</div>
								<div className="text-lg font-bold text-emerald-600">
									{formatCurrency(kelebihan)}
								</div>
							</div>
						)}
					</div>
				</div>

				<div className="flex flex-col sm:flex-row gap-3">
					<Button variant="secondary" onClick={handlePrint}>
						<Printer className="w-4 h-4 mr-2" /> Cetak Tagihan
					</Button>
					{isManualInvoice && (
						<Button variant="secondary" onClick={handleOpenEditInvoice}>
							<Edit2 className="w-4 h-4 mr-2" /> Edit Keterangan
						</Button>
					)}
					{canDeleteInvoice && (
						<Button
							variant="secondary"
							className="text-rose-700 border-rose-200 hover:bg-rose-50"
							onClick={() => setIsDeleteInvoiceOpen(true)}
						>
							<Trash2 className="w-4 h-4 mr-2" /> Hapus Tagihan
						</Button>
					)}
					{invoice.status !== "paid" && (
						<Link
							to="/keuangan/pembayaran/baru"
							search={{
								student_id: invoice.student?.id,
								invoice_id: invoice.id,
							}}
						>
							<Button variant="primary">+ Catat Pembayaran</Button>
						</Link>
					)}
				</div>
			</div>

			{/* Columns */}
			<div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
				{/* Left Col: Items */}
				<div
					className={`space-y-6 ${isRegistration ? "lg:col-span-2" : "lg:col-span-3"}`}
				>
					<div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
						<div className="px-4 py-5 sm:px-6 border-b border-gray-200 flex justify-between items-center bg-gray-50">
							<h3 className="text-base font-semibold leading-6 text-gray-900">
								Rincian Item Tagihan
							</h3>
							{invoice.status !== "paid" && (
								<Button
									variant="secondary"
									size="sm"
									onClick={handleOpenAddItem}
								>
									<Plus className="w-4 h-4 mr-1" /> Tambah Item
								</Button>
							)}
						</div>
						<ul className="divide-y divide-gray-200">
							{(invoice.items as any[])?.map((item: any) =>
								renderItemRow(item),
							)}
						</ul>
					</div>
				</div>

				{/* Right Col: Installments (if registration) and Payment History */}
				<div className="space-y-6 lg:col-span-1">
					{isRegistration && (
						<div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
							<div className="px-4 py-5 sm:px-6 border-b border-gray-200 flex justify-between items-center bg-gray-50">
								<h3 className="text-base font-semibold leading-6 text-gray-900 flex items-center">
									<CalendarDays className="w-4 h-4 mr-2" /> Jadwal Cicilan
								</h3>
								<Button
									variant="ghost"
									size="sm"
									onClick={handleOpenInstallments}
								>
									Atur
								</Button>
							</div>
							<div className="p-4 sm:px-6">
								{installments.length === 0 ? (
									<p className="text-sm text-gray-500 italic">
										Belum ada jadwal cicilan.
									</p>
								) : (
									<div className="space-y-4">
										{installments.map((inst: any) => (
											<div
												key={inst.id}
												className="flex justify-between border-b border-gray-100 pb-2 last:border-0 last:pb-0"
											>
												<div>
													<p className="text-sm font-medium text-gray-900">
														Cicilan {inst.installment_number}
													</p>
													<p className="text-xs text-gray-500">
														{formatDate(inst.due_date)}
													</p>
												</div>
												<p className="text-sm font-semibold text-gray-900">
													{formatCurrency(Number(inst.amount))}
												</p>
											</div>
										))}
									</div>
								)}
							</div>
						</div>
					)}

					{/* Payment History */}
					<div className="bg-white rounded-xl shadow-sm ring-1 ring-gray-900/5 overflow-hidden">
						<div className="px-4 py-5 sm:px-6 border-b border-gray-200 bg-gray-50">
							<h3 className="text-base font-semibold leading-6 text-gray-900">
								Riwayat Pembayaran
							</h3>
						</div>
						{invoice.payments && invoice.payments.length > 0 ? (
							<table className="min-w-full divide-y divide-gray-300">
								<thead className="bg-gray-50">
									<tr>
										<th className="py-3 pl-6 pr-3 text-left text-sm font-semibold text-gray-900">
											No. Ref / Tanggal
										</th>
										<th className="px-3 py-3 text-left text-sm font-semibold text-gray-900">
											Sumber
										</th>
										<th className="px-3 py-3 text-left text-sm font-semibold text-gray-900">
											Petugas
										</th>
										<th className="px-3 py-3 text-right text-sm font-semibold text-gray-900 pr-6">
											Nominal
										</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-gray-100">
									{invoice.payments.map((p: any) => (
										<tr key={p.id} className="hover:bg-gray-50">
											<td className="py-3 pl-6 pr-3 text-sm text-gray-900">
												<Link
													to="/keuangan/pembayaran/$id"
													params={{ id: p.id.toString() }}
													search={{}}
													className="font-mono font-medium text-indigo-600 hover:text-indigo-900 inline-flex items-center"
												>
													#{p.id}{" "}
													<ChevronRight className="w-3.5 h-3.5 ml-0.5" />
												</Link>
												<div className="text-xs text-gray-500 mt-0.5">
													{formatDate(p.payment_date)}
												</div>
											</td>
											<td className="px-3 py-3 text-sm text-gray-500">
												{p.source === "cash" ? "Tunai (Kas)" : "Tabungan"}
											</td>
											<td className="px-3 py-3 text-sm text-gray-500">
												{p.created_by?.full_name || "-"}
											</td>
											<td className="px-3 py-3 text-sm text-right font-medium text-gray-900 pr-6 tabular-nums">
												{formatCurrency(Number(p.amount))}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						) : (
							<div className="p-4 sm:px-6">
								<p className="text-sm text-gray-500 italic">
									Belum ada pembayaran untuk tagihan ini.
								</p>
							</div>
						)}
					</div>
				</div>
			</div>

			{/* Modals & SlideOvers */}
			<SlideOver
				isOpen={isAddItemOpen || !!editingItem}
				onClose={() => {
					setIsAddItemOpen(false);
					setEditingItem(null);
				}}
				title={`${editingItem ? "Edit" : "Tambah"} Item Tagihan${
					periodeStr ? ` — ${periodeStr}` : ""
				}`}
			>
				<form
					onSubmit={handleSaveItem}
					className="flex h-full flex-col bg-white"
				>
					<div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 space-y-6">
						{/* Dropdown pilih item tarif (hanya mode tambah, bukan edit) */}
						{!editingItem && (
							<div>
								<label className="block text-sm font-medium leading-6 text-gray-900 mb-2">
									Pilih Item dari Daftar Tarif
								</label>
								<select
									value={selectedFeeItemId}
									onChange={(e) => handleFeeItemSelect(e.target.value)}
									className="block w-full rounded-md border-0 py-1.5 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-indigo-600 sm:text-sm sm:leading-6"
								>
									<option value="">— Pilih item tagihan —</option>
									{Object.entries(feeItemsByCategory).map(([cat, items]) => (
										<optgroup key={cat} label={categoryLabels[cat] || cat}>
											{(items as any[]).map((fi: any) => (
												<option key={fi.id} value={fi.id.toString()}>
													{fi.name} — {formatCurrency(fi.amount)}
													{fi.unit === "per_day"
														? " /hari"
														: fi.unit === "per_monday"
															? " /Senin"
															: ""}
												</option>
											))}
										</optgroup>
									))}
									<option value="custom">
										--- Input Manual (Insidental) ---
									</option>
								</select>
								{filteredFeeItems.length === 0 && allFeeItems.length > 0 && (
									<p className="mt-1 text-xs text-amber-600">
										Tidak ada tarif yang sesuai untuk profil siswa ini. Anda
										bisa menambahkan item secara manual.
									</p>
								)}
								{allFeeItems.length === 0 && (
									<p className="mt-1 text-xs text-amber-600">
										Data item tarif belum tersedia. Anda bisa menambahkan item
										secara manual.
									</p>
								)}
							</div>
						)}

						{/* === FORM FIELDS BERDASARKAN UNIT TYPE === */}

						{/* Mode Edit — item berbasis kuantitas (per_day/per_monday) */}
						{editingItem &&
							editingItem.quantity != null &&
							editingItem.unit_price != null && (
								<>
									<FormField
										id="itemName"
										label="Nama Item"
										value={itemName}
										onChange={() => {}}
										disabled
									/>
									<div className="bg-gray-50 rounded-md p-3 border border-gray-200">
										<div className="text-xs text-gray-500 mb-1">
											Tarif per{" "}
											{editingItem.category === "savings_mandatory"
												? "Senin"
												: "Hari"}
										</div>
										<div className="text-sm font-semibold text-gray-900">
											{formatCurrency(editingItem.unit_price)} /{" "}
											{editingItem.category === "savings_mandatory"
												? "Senin"
												: "hari"}
										</div>
									</div>
									<FormField
										id="editUnitQuantity"
										type="number"
										label={
											editingItem.category === "savings_mandatory"
												? "Jumlah Senin"
												: "Jumlah Hari"
										}
										value={unitQuantity}
										onChange={(e: any) => setUnitQuantity(e.target.value)}
										required
										min={editingItem.category === "facility" ? "0" : "1"}
										max="31"
										placeholder={
											editingItem.category === "savings_mandatory"
												? "Masukkan jumlah Senin"
												: "Masukkan jumlah hari efektif"
										}
									/>
									{editingItem.category === "facility" &&
									Number(unitQuantity) === 0 ? (
										<div className="bg-amber-50 rounded-md p-3 border border-amber-200 text-sm text-amber-800">
											0 hari akan men-skip tagihan fasilitas bulan ini.
										</div>
									) : (
										Number(unitQuantity) > 0 && (
											<div className="bg-indigo-50 rounded-md p-3 border border-indigo-200">
												<div className="text-xs text-indigo-600 mb-1">
													Total
												</div>
												<div className="text-lg font-bold text-indigo-700">
													{formatCurrency(
														Number(unitQuantity) * editingItem.unit_price,
													)}
												</div>
												<div className="text-xs text-indigo-500 mt-0.5">
													{formatCurrency(editingItem.unit_price)} &times;{" "}
													{unitQuantity}{" "}
													{editingItem.category === "savings_mandatory"
														? "Senin"
														: "hari"}
												</div>
											</div>
										)
									)}
								</>
							)}

						{/* Mode Edit — item flat (tanpa kuantitas) */}
						{editingItem &&
							(editingItem.quantity == null ||
								editingItem.unit_price == null) && (
								<>
									<FormField
										id="itemName"
										label="Nama Item"
										value={itemName}
										onChange={(e: any) => setItemName(e.target.value)}
										required
									/>
									{editingItem.is_koperasi &&
									editingItem.koperasi_product_id ? (
										<div className="mb-4">
											<label className="block text-sm font-medium leading-6 text-gray-900 mb-2">
												Pilih Varian Barang Koperasi
											</label>
											<select
												value={selectedVariantId || ""}
												onChange={(e) => {
													const variantId = e.target.value
														? Number(e.target.value)
														: undefined;
													setSelectedVariantId(variantId);
													// Find product and variant price to auto-update amount
													const product = products?.find(
														(p) => p.id === editingItem.koperasi_product_id,
													);
													const variant = product?.variants?.find(
														(v) => v.id === variantId,
													);
													if (variant) {
														setItemAmount(variant.sale_price.toString());
													}
												}}
												className="block w-full rounded-md border-0 py-1.5 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-indigo-600 sm:text-sm sm:leading-6"
												required
											>
												<option value="">-- Pilih Varian --</option>
												{products
													?.find(
														(p) => p.id === editingItem.koperasi_product_id,
													)
													?.variants?.map((v) => (
														<option key={v.id} value={v.id}>
															{v.name} — {formatCurrency(v.sale_price)} (Stok:{" "}
															{v.stock})
														</option>
													))}
											</select>
										</div>
									) : null}
									<FormField
										id="itemAmount"
										type="number"
										label="Nominal (Rp)"
										value={itemAmount}
										onChange={(e: any) => setItemAmount(e.target.value)}
										required
										min={
											editingItem.category === "adjustment" ? undefined : "1"
										}
										disabled={
											!!(
												editingItem.is_koperasi &&
												editingItem.koperasi_product_id
											)
										}
									/>
								</>
							)}

						{/* Mode Tambah: unit = fixed — nama & nominal read-only */}
						{!editingItem && selectedFeeItem?.unit === "fixed" && (
							<>
								<FormField
									id="itemName"
									label="Nama Item"
									value={itemName}
									onChange={() => {}}
									disabled
								/>
								<FormField
									id="itemAmount"
									type="number"
									label="Nominal (Rp)"
									value={itemAmount}
									onChange={() => {}}
									disabled
								/>
							</>
						)}

						{/* Mode Tambah: unit = per_day — tarif/hari + input jumlah hari */}
						{!editingItem && selectedFeeItem?.unit === "per_day" && (
							<>
								<FormField
									id="itemName"
									label="Nama Item"
									value={itemName}
									onChange={() => {}}
									disabled
								/>
								<div className="bg-gray-50 rounded-md p-3 border border-gray-200">
									<div className="text-xs text-gray-500 mb-1">
										Tarif per Hari
									</div>
									<div className="text-sm font-semibold text-gray-900">
										{formatCurrency(selectedFeeItem.amount)} / hari
									</div>
								</div>
								<FormField
									id="unitQuantity"
									type="number"
									label="Jumlah Hari"
									value={unitQuantity}
									onChange={(e: any) => setUnitQuantity(e.target.value)}
									required
									min="1"
									placeholder="Masukkan jumlah hari efektif"
								/>
								{Number(unitQuantity) > 0 && (
									<div className="bg-indigo-50 rounded-md p-3 border border-indigo-200">
										<div className="text-xs text-indigo-600 mb-1">Total</div>
										<div className="text-lg font-bold text-indigo-700">
											{formatCurrency(calculatedAmount)}
										</div>
										<div className="text-xs text-indigo-500 mt-0.5">
											{formatCurrency(selectedFeeItem.amount)} x {unitQuantity}{" "}
											hari
										</div>
									</div>
								)}
							</>
						)}

						{/* Mode Tambah: unit = per_monday — tarif/Senin + input jumlah Senin */}
						{!editingItem && selectedFeeItem?.unit === "per_monday" && (
							<>
								<FormField
									id="itemName"
									label="Nama Item"
									value={itemName}
									onChange={() => {}}
									disabled
								/>
								<div className="bg-gray-50 rounded-md p-3 border border-gray-200">
									<div className="text-xs text-gray-500 mb-1">
										Tarif per Senin
									</div>
									<div className="text-sm font-semibold text-gray-900">
										{formatCurrency(selectedFeeItem.amount)} / Senin
									</div>
								</div>
								<FormField
									id="unitQuantity"
									type="number"
									label="Jumlah Senin"
									value={unitQuantity}
									onChange={(e: any) => setUnitQuantity(e.target.value)}
									required
									min="1"
									placeholder="Masukkan jumlah hari Senin"
								/>
								{Number(unitQuantity) > 0 && (
									<div className="bg-indigo-50 rounded-md p-3 border border-indigo-200">
										<div className="text-xs text-indigo-600 mb-1">Total</div>
										<div className="text-lg font-bold text-indigo-700">
											{formatCurrency(calculatedAmount)}
										</div>
										<div className="text-xs text-indigo-500 mt-0.5">
											{formatCurrency(selectedFeeItem.amount)} x {unitQuantity}{" "}
											Senin
										</div>
									</div>
								)}
							</>
						)}

						{/* Mode Tambah: Custom / Manual */}
						{!editingItem && selectedFeeItemId === "custom" && (
							<>
								<FormField
									id="itemName"
									label="Nama Item"
									value={itemName}
									onChange={(e: any) => setItemName(e.target.value)}
									required
									placeholder="Masukkan nama item"
								/>
								<FormField
									id="itemAmount"
									type="number"
									label="Nominal (Rp)"
									value={itemAmount}
									onChange={(e: any) => setItemAmount(e.target.value)}
									required
									min={itemCategory === "adjustment" ? undefined : "1"}
									placeholder={
										itemCategory === "adjustment"
											? "Negatif untuk potongan, mis. -80000"
											: "Masukkan nominal"
									}
								/>
								<div>
									<label className="block text-sm font-medium leading-6 text-gray-900 mb-2">
										Kategori
									</label>
									<select
										value={itemCategory}
										onChange={(e: any) => setItemCategory(e.target.value)}
										className="block w-full rounded-md border-0 py-1.5 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-indigo-600 sm:text-sm sm:leading-6"
									>
										<option value="incidental">Insidental / Tambahan</option>
										<option value="adjustment">
											Penyesuaian (potongan / kelebihan bayar)
										</option>
									</select>
									{itemCategory === "adjustment" && (
										<p className="mt-1 text-xs text-gray-500">
											Baris ini langsung berstatus lunas dan tidak menagihkan
											pembayaran baru. Gunakan nominal negatif untuk potongan.
										</p>
									)}
								</div>
							</>
						)}
					</div>
					<div className="flex-shrink-0 border-t border-gray-200 px-4 py-5 sm:px-6 flex justify-end gap-3">
						<Button
							type="button"
							variant="secondary"
							onClick={() => {
								setIsAddItemOpen(false);
								setEditingItem(null);
							}}
						>
							Batal
						</Button>
						<Button
							type="submit"
							variant="primary"
							disabled={
								saveGuard.current ||
								addItemMutation.isPending ||
								editItemMutation.isPending ||
								!canSubmit
							}
						>
							Simpan
						</Button>
					</div>
				</form>
			</SlideOver>

			<SlideOver
				isOpen={isInstallmentOpen}
				onClose={() => setIsInstallmentOpen(false)}
				title="Atur Jadwal Cicilan"
			>
				<form
					onSubmit={handleSaveInstallments}
					className="flex h-full flex-col bg-white"
				>
					<div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 space-y-6">
						<div className="bg-blue-50 p-3 rounded-md text-sm text-blue-800 mb-4">
							Total Tagihan: <strong>{formatCurrency(totalAmount)}</strong>
							<br />
							Total Cicilan Dibuat:{" "}
							<strong>
								{formatCurrency(
									installmentItems.reduce(
										(acc, curr) => acc + Number(curr.amount),
										0,
									),
								)}
							</strong>
						</div>

						{installmentItems.map((item, idx) => (
							<div
								key={idx}
								className="border border-gray-200 rounded-md p-4 relative group"
							>
								<button
									type="button"
									onClick={() =>
										setInstallmentItems((prev) =>
											prev.filter((_, i) => i !== idx),
										)
									}
									className="absolute top-2 right-2 text-gray-400 hover:text-rose-600"
								>
									<Trash2 className="w-4 h-4" />
								</button>
								<h4 className="text-sm font-semibold mb-3">
									Cicilan {idx + 1}
								</h4>
								<div className="space-y-3">
									<FormField
										id={`inst_amount_${idx}`}
										type="number"
										label="Nominal (Rp)"
										value={item.amount || ""}
										onChange={(e: any) => {
											const newArr = [...installmentItems];
											newArr[idx].amount = Number(e.target.value);
											setInstallmentItems(newArr);
										}}
										required
									/>
									<FormField
										id={`inst_date_${idx}`}
										type="date"
										label="Jatuh Tempo"
										value={item.due_date}
										onChange={(e: any) => {
											const newArr = [...installmentItems];
											newArr[idx].due_date = e.target.value;
											setInstallmentItems(newArr);
										}}
										required
									/>
								</div>
							</div>
						))}

						<Button
							type="button"
							variant="secondary"
							className="w-full"
							onClick={() =>
								setInstallmentItems((prev) => [
									...prev,
									{
										amount: 0,
										due_date: "",
										installment_number: prev.length + 1,
										notes: "",
									},
								])
							}
						>
							+ Tambah Baris Cicilan
						</Button>
					</div>
					<div className="flex-shrink-0 border-t border-gray-200 px-4 py-5 sm:px-6 flex justify-end gap-3">
						<Button
							type="button"
							variant="secondary"
							onClick={() => setIsInstallmentOpen(false)}
						>
							Batal
						</Button>
						<Button
							type="submit"
							variant="primary"
							disabled={
								installmentGuard.current || installmentsMutation.isPending
							}
						>
							Simpan Jadwal
						</Button>
					</div>
				</form>
			</SlideOver>

			<ConfirmDialog
				open={!!deletingItem}
				onCancel={() => setDeletingItem(null)}
				onConfirm={() => {
					if (deletingItem) {
						deleteItemMutation.mutate({
							id: Number(id),
							itemId: deletingItem.id,
						});
					}
				}}
				title="Hapus Item Tagihan"
				variant="danger"
				confirmLabel="Hapus Item"
			>
				<p>
					Apakah Anda yakin ingin menghapus item{" "}
					<strong>{deletingItem?.name}</strong> senilai{" "}
					<strong>{formatCurrency(Number(deletingItem?.amount))}</strong> dari
					tagihan ini?
				</p>
				<p className="mt-2 text-sm text-gray-500">
					Tindakan ini tidak dapat dibatalkan.
				</p>
			</ConfirmDialog>

			<SlideOver
				isOpen={isEditInvoiceOpen}
				onClose={() => setIsEditInvoiceOpen(false)}
				title="Edit Keterangan Tagihan"
				footer={
					<>
						<Button
							type="button"
							variant="secondary"
							onClick={() => setIsEditInvoiceOpen(false)}
							disabled={updateInvoiceMutation.isPending}
						>
							Batal
						</Button>
						<Button
							type="button"
							variant="primary"
							onClick={handleSaveEditInvoice}
							disabled={updateInvoiceMutation.isPending}
						>
							{updateInvoiceMutation.isPending ? "Menyimpan..." : "Simpan"}
						</Button>
					</>
				}
			>
				<form onSubmit={handleSaveEditInvoice} className="space-y-6">
					<div>
						<label
							htmlFor="edit-invoice-notes"
							className="block text-sm font-medium leading-6 text-gray-900"
						>
							Keterangan
							{invoice.type === "arrears" && (
								<span className="text-red-500"> *</span>
							)}
						</label>
						<textarea
							id="edit-invoice-notes"
							rows={3}
							value={editNotes}
							onChange={(e) => setEditNotes(e.target.value)}
							className="mt-2 block w-full rounded-md border-0 py-2 text-gray-900 ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-indigo-600 sm:text-sm"
						/>
						{invoice.type === "arrears" && (
							<p className="mt-1 text-xs text-gray-500">
								Keterangan wajib diisi untuk tagihan tunggakan.
							</p>
						)}
					</div>

					<FormField
						id="edit-invoice-due-date"
						type="date"
						label="Jatuh Tempo (opsional)"
						value={editDueDate}
						onChange={(e) => setEditDueDate(e.target.value)}
					/>
				</form>
			</SlideOver>

			<ConfirmDialog
				open={isDeleteInvoiceOpen}
				onCancel={() => setIsDeleteInvoiceOpen(false)}
				onConfirm={() => {
					if (invoiceActionGuard.current) return;
					invoiceActionGuard.current = true;
					deleteInvoiceMutation.mutate({ id: Number(id) });
				}}
				title="Hapus Tagihan"
				variant="danger"
				confirmLabel="Hapus Tagihan"
			>
				<p>
					Apakah Anda yakin ingin menghapus tagihan ini senilai{" "}
					<strong>{formatCurrency(totalAmount)}</strong>?
				</p>
				<p className="mt-2 text-sm text-gray-500">
					Tagihan yang dihapus tidak lagi dihitung sebagai tunggakan siswa.
					Tindakan ini tidak dapat dibatalkan.
				</p>
			</ConfirmDialog>
		</div>
	);
}
