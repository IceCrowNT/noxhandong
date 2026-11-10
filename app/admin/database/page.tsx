import { AlertCircle, Database, FileSpreadsheet, FileText, Search } from "lucide-react";

import { AdminFrame } from "@/components/admin/admin-frame";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePermission } from "@/src/modules/auth/current-user";
import { getApartmentDashboardData } from "@/src/modules/apartments/dashboard";
import { searchGlobalFinancialData } from "@/src/modules/apartments/financial-profile";
import { formatVietnamDateTime } from "@/src/modules/shared/utils/date-time";
import { cn } from "@/lib/utils";
import { ApartmentFinancialProfileView } from "./apartment-financial-profile";
import { TransactionSearchResults } from "./transaction-search-results";
import { AutoSubmitMonthInput } from "@/components/admin/auto-submit-month-input";
import { AutoSubmitSelect } from "@/components/admin/auto-submit-select";

type DatabasePageProps = {
  searchParams?: Promise<{
    ky_phi?: string;
    thang_da_dong?: string;
    xuat_thang?: string;
    ma_can_tra_cuu?: string;
  }>;
};

function formatDateTime(value: string | null) {
  return formatVietnamDateTime(value);
}

function formatNumber(value: number | null | undefined) {
  return typeof value === "number" ? value.toLocaleString("vi-VN") : "-";
}

function periodToMonthInput(period: string | null | undefined) {
  const match = String(period || "").match(/^T(\d{1,2})-(\d{4})$/i);
  if (!match) return "";
  const month = String(Number(match[1])).padStart(2, "0");
  const year = match[2];
  return `${year}-${month}`;
}

function monthInputToPeriod(value: string | null | undefined) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;
  return `T${Number(match[2])}-${match[1]}`;
}

function normalizeMonthInput(value: string | null | undefined) {
  return /^\d{4}-\d{2}$/.test(String(value || "")) ? String(value) : "";
}

type FeeNoticeApartment = {
  code: string;
  remainderAmount: number;
  missingAmount: number;
  unitFee: number;
  chuHo: string | null;
};

type FeeNoticeGroup = {
  lot: string;
  apartments?: FeeNoticeApartment[];
  apartmentCodes: string[];
};

type FeeNoticePartialApartment = {
  code: string;
  lot: string;
  chuHo: string | null;
  remainderAmount: number;
  missingAmount: number;
  unitFee: number;
};

function FeeNoticeList({
  options,
  selected,
  selectedPeriod,
}: {
  options: Array<{ key: string; label: string; count: number }>;
  selected: {
    key: string;
    label: string;
    count: number;
    apartmentGroups: FeeNoticeGroup[];
    partialApartments?: FeeNoticePartialApartment[];
    noticePeriod: { label: string; paidThrough: string };
  } | null;
  selectedPeriod: string | null;
}) {
  if (!options.length || !selected) return null;

  return (
    <Card className="bg-white/90">
      <CardHeader className="gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <CardTitle>Lập danh sách thông báo thu phí</CardTitle>
          <CardDescription>
            Lọc các căn đã đóng đến một mốc tháng; không gồm căn đã đóng vượt mốc.
          </CardDescription>
        </div>
        <form action="/admin/database" className="flex flex-wrap items-end gap-3 ml-auto">
          <div className="flex flex-wrap items-end gap-2">
            {selectedPeriod ? <input name="ky_phi" type="hidden" value={selectedPeriod} /> : null}
            <label className="grid gap-1.5 text-sm font-medium text-[var(--text)]">
              Đã đóng chính xác đến
              <AutoSubmitSelect
                name="thang_da_dong"
                defaultValue={selected.key}
              >
                {options.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.label} · {formatNumber(option.count)} căn
                  </option>
                ))}
              </AutoSubmitSelect>
            </label>
          </div>
          
          {selectedPeriod ? (
            <div className="flex flex-wrap gap-2">
              <Button asChild type="button" variant="outline">
                <a
                  href={`/api/export/fee-notice-list?period=${encodeURIComponent(selectedPeriod)}&paidThrough=${encodeURIComponent(
                    selected.noticePeriod.paidThrough,
                  )}`}
                >
                  <FileSpreadsheet size={16} aria-hidden="true" className="mr-2" />
                  Xuất Excel
                </a>
              </Button>
              <Button asChild type="button" variant="default">
                <a
                  href={`/api/export/fee-notice-docx?period=${encodeURIComponent(selectedPeriod)}&paidThrough=${encodeURIComponent(
                    selected.noticePeriod.paidThrough,
                  )}`}
                >
                  <FileText size={16} aria-hidden="true" className="mr-2" />
                  Xuất Word
                </a>
              </Button>
            </div>
          ) : null}
        </form>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-[var(--line)] bg-white p-3">
            <span className="text-xs font-semibold uppercase text-[var(--muted)]">Mốc đã đóng</span>
            <strong className="mt-1 block text-lg">{selected.label}</strong>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-white p-3">
            <span className="text-xs font-semibold uppercase text-[var(--muted)]">Kỳ thông báo 6 tháng</span>
            <strong className="mt-1 block text-lg text-[var(--accent)]">{selected.noticePeriod.label}</strong>
          </div>
          <div className="rounded-lg border border-[var(--line)] bg-white p-3">
            <span className="text-xs font-semibold uppercase text-[var(--muted)]">Số căn cần thông báo</span>
            <strong className="mt-1 block text-lg">{formatNumber(selected.count)} căn</strong>
          </div>
        </div>

        {selected.partialApartments && selected.partialApartments.length > 0 ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 font-semibold text-amber-950">
                <AlertCircle size={18} className="text-amber-600 shrink-0" />
                <span>Danh sách căn có số dư đóng lẻ cần thu bù ({selected.partialApartments.length} căn)</span>
              </div>
              <span className="text-xs text-amber-800">
                Đã đạt mốc đóng này, cần thu bổ sung phần thiếu cho kỳ tiếp theo
              </span>
            </div>
            <div className="overflow-x-auto rounded-md border border-amber-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-amber-200 bg-amber-100/50 text-xs font-semibold uppercase text-amber-900">
                    <th className="py-2.5 px-3">Mã căn</th>
                    <th className="py-2.5 px-3">Lô</th>
                    <th className="py-2.5 px-3">Chủ hộ</th>
                    <th className="py-2.5 px-3 text-right">Tiền dư hiện có</th>
                    <th className="py-2.5 px-3 text-right">Đơn giá tháng</th>
                    <th className="py-2.5 px-3 text-right">Cần thu bù</th>
                    <th className="py-2.5 px-3 text-center">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-100">
                  {selected.partialApartments.map((item) => (
                    <tr key={item.code} className="hover:bg-amber-50/50">
                      <td className="py-2.5 px-3 font-bold text-amber-950">{item.code}</td>
                      <td className="py-2.5 px-3 text-amber-900">{item.lot}</td>
                      <td className="py-2.5 px-3 text-slate-700">{item.chuHo || "-"}</td>
                      <td className="py-2.5 px-3 text-right font-medium text-emerald-700">
                        +{formatNumber(item.remainderAmount)} đ
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--muted)]">
                        {formatNumber(item.unitFee)} đ
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-red-600">
                        -{formatNumber(item.missingAmount)} đ
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <Button asChild size="sm" variant="outline" className="h-7 text-xs bg-white border-amber-300 hover:bg-amber-100">
                          <a href={`/admin/database?ma_can_tra_cuu=${encodeURIComponent(item.code)}`}>
                            Tra cứu
                          </a>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="max-h-96 space-y-3 overflow-y-auto overscroll-contain rounded-lg border border-[var(--line)] bg-white p-3">
          {selected.apartmentGroups.map((group) => (
            <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3" key={group.lot}>
              <div className="mb-3 flex items-center justify-between gap-3 border-b border-[var(--line)] pb-2">
                <strong className="text-base text-[var(--accent)]">Lô {group.lot}</strong>
                <span className="text-xs font-semibold text-[var(--muted)]">
                  {formatNumber(group.apartmentCodes.length)} căn
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                {group.apartments ? (
                  group.apartments.map((apt) => {
                    const isPartial = apt.remainderAmount > 0;
                    return (
                      <div
                        className={cn(
                          "rounded-md border px-2 py-2 text-center text-sm transition-colors",
                          isPartial
                            ? "border-amber-400 bg-amber-50 text-amber-950 shadow-sm ring-1 ring-amber-300"
                            : "border-[var(--line)] bg-white font-semibold"
                        )}
                        key={apt.code}
                      >
                        <div className="font-bold">{apt.code}</div>
                        {isPartial ? (
                          <div className="mt-1 text-[11px] leading-tight font-normal">
                            <span className="text-emerald-700 font-semibold block">Dư +{formatNumber(apt.remainderAmount)} đ</span>
                            <span className="text-red-600 font-bold block">Bù -{formatNumber(apt.missingAmount)} đ</span>
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                ) : (
                  group.apartmentCodes.map((code) => (
                    <div
                      className="rounded-md border border-[var(--line)] bg-white px-2 py-2 text-center text-sm font-semibold"
                      key={code}
                    >
                      {code}
                    </div>
                  ))
                )}
              </div>
            </section>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

type AllPartialApartmentItem = {
  code: string;
  lot: string;
  chuHo: string | null;
  paidThroughText: string;
  resolvedMonth: number | null;
  resolvedYear: number | null;
  remainderAmount: number;
  unitFee: number;
  missingAmount: number;
  targetMonthLabel: string;
};

function AllPartialApartmentsCard({
  apartments = [],
}: {
  apartments?: AllPartialApartmentItem[];
}) {
  const totalCount = apartments.length;
  const totalRemainder = apartments.reduce((acc, a) => acc + a.remainderAmount, 0);
  const totalMissing = apartments.reduce((acc, a) => acc + a.missingAmount, 0);

  return (
    <Card className="bg-white/90">
      <CardHeader className="gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-amber-900">
            <AlertCircle size={14} aria-hidden="true" className="text-amber-600" />
            Theo dõi số dư dở dang
          </div>
          <CardTitle>Danh sách căn hộ có số dư tiền dở dang toàn tòa</CardTitle>
          <CardDescription>
            Tất cả căn hộ đang có số dư bảo lưu chưa đủ 1 tháng (cần đối chiếu và thu bù phần thiếu để hoàn thành tháng tiếp theo).
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900 border border-amber-300">
            {formatNumber(totalCount)} căn có số dư
          </span>
        </div>
      </CardHeader>
      <CardContent>
        {totalCount === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--muted)]">
            Hiện không có căn hộ nào có số dư lẻ dở dang trên toàn tòa.
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                <span className="text-[11px] font-semibold uppercase text-amber-900">Số căn có số dư</span>
                <strong className="mt-1 block text-2xl text-amber-950">{formatNumber(totalCount)} căn</strong>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                <span className="text-[11px] font-semibold uppercase text-emerald-900">Tổng tiền dư hiện có</span>
                <strong className="mt-1 block text-2xl text-emerald-700">+{formatNumber(totalRemainder)} đ</strong>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
                <span className="text-[11px] font-semibold uppercase text-red-900">Tổng tiền cần thu bù</span>
                <strong className="mt-1 block text-2xl text-red-600">-{formatNumber(totalMissing)} đ</strong>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[var(--line)] bg-white">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--line)] bg-[var(--surface)] text-xs font-semibold uppercase text-[var(--muted)]">
                    <th className="py-3 px-4">Mã căn</th>
                    <th className="py-3 px-3">Lô</th>
                    <th className="py-3 px-3">Chủ hộ</th>
                    <th className="py-3 px-3">Đã đóng đủ đến</th>
                    <th className="py-3 px-3 text-right">Tiền dư hiện có</th>
                    <th className="py-3 px-3 text-right">Đơn giá tháng</th>
                    <th className="py-3 px-3 text-right">Cần thu bù</th>
                    <th className="py-3 px-3 text-center">Mục tiêu đóng</th>
                    <th className="py-3 px-4 text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {apartments.map((apt) => (
                    <tr key={apt.code} className="hover:bg-amber-50/40 transition-colors">
                      <td className="py-3 px-4 font-bold text-[var(--text)]">
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-950 border border-amber-200">
                          {apt.code}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-medium text-[var(--muted)]">{apt.lot}</td>
                      <td className="py-3 px-3 text-[var(--text)]">{apt.chuHo || "-"}</td>
                      <td className="py-3 px-3 font-medium text-[var(--text)]">
                        {apt.resolvedMonth && apt.resolvedYear
                          ? `Hết T${apt.resolvedMonth}/${apt.resolvedYear}`
                          : apt.paidThroughText}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-emerald-700">
                        +{formatNumber(apt.remainderAmount)} đ
                      </td>
                      <td className="py-3 px-3 text-right text-[var(--muted)]">
                        {formatNumber(apt.unitFee)} đ
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-red-600">
                        -{formatNumber(apt.missingAmount)} đ
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 border border-blue-200">
                          {apt.targetMonthLabel || "Kỳ tiếp theo"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                          <a href={`/admin/database?ma_can_tra_cuu=${encodeURIComponent(apt.code)}`}>
                            Tra cứu
                          </a>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default async function AdminDatabasePage({ searchParams }: DatabasePageProps) {
  const account = await requirePermission("VIEW_DASHBOARD");
  const params = searchParams ? await searchParams : undefined;
  const maCanTraCuu = params?.ma_can_tra_cuu;
  const globalSearch = maCanTraCuu ? await searchGlobalFinancialData(maCanTraCuu) : null;
  const data = await getApartmentDashboardData("", params?.ky_phi, params?.thang_da_dong);
  const latestImport = data.latestImports[0] || null;
  const feeOverview = data.summary.feeOverview;
  const defaultExportMonth =
    normalizeMonthInput(params?.xuat_thang) ||
    periodToMonthInput(data.summary.selectedFeePeriod) ||
    periodToMonthInput(data.summary.currentBatch?.ky_du_lieu) ||
    "";
  const requestedExportPeriod = monthInputToPeriod(defaultExportMonth);
  const exportPeriodExists = requestedExportPeriod
    ? data.summary.publishedFeePeriods.some((period) => period.period === requestedExportPeriod)
    : false;
  const exportPeriod =
    exportPeriodExists && requestedExportPeriod
      ? requestedExportPeriod
      : data.summary.selectedFeePeriod || data.summary.currentBatch?.ky_du_lieu || null;
  const exportPeriodLabel = exportPeriod || "Chưa chọn kỳ dữ liệu";

  return (
    <AdminFrame
      activeKey="database"
      badge="Cơ sở dữ liệu"
      title="Cơ sở dữ liệu"
      description={`${account.ten_hien_thi || account.ten_dang_nhap} có thể xuất file và lập danh sách thông báo thu phí từ dữ liệu đã công khai.`}
    >
      <section className="mb-5">
        <Card className="bg-white/90">
          <CardHeader>
            <CardTitle>Tra cứu thông tin tài chính căn hộ</CardTitle>
            <CardDescription>Nhập mã căn hộ để xem toàn bộ lịch sử thu phí và bằng chứng giao dịch.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action="/admin/database" className="flex flex-wrap items-end gap-2 max-w-md">
              <label className="grid flex-1 gap-1 text-xs font-semibold text-[var(--muted)]">
                Mã căn hộ
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-[var(--muted)]">
                    <Search size={16} aria-hidden="true" />
                  </div>
                  <input
                    name="ma_can_tra_cuu"
                    className="block h-10 w-full rounded-md border border-[var(--line)] bg-white py-2 pl-10 pr-3 text-sm placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                    placeholder="Nhập mã căn, tên người chuyển, số tài khoản, nội dung..."
                    defaultValue={maCanTraCuu || ""}
                  />
                </div>
              </label>
              <Button type="submit" variant="default">Tra cứu</Button>
            </form>

            {maCanTraCuu && globalSearch && (
              <div className="mt-6">
                {globalSearch.apartmentProfile ? (
                  <ApartmentFinancialProfileView data={globalSearch.apartmentProfile} />
                ) : null}

                {globalSearch.transactions.length > 0 || globalSearch.boSung.length > 0 ? (
                  <TransactionSearchResults transactions={globalSearch.transactions} boSung={globalSearch.boSung} />
                ) : null}

                {!globalSearch.apartmentProfile && globalSearch.transactions.length === 0 && globalSearch.boSung.length === 0 && (
                  <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-600">
                    Không tìm thấy dữ liệu nào khớp với từ khóa <strong>{maCanTraCuu}</strong>.
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="mb-5">
        <Card className="bg-white/90">
          <CardHeader className="gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
                <Database size={14} aria-hidden="true" />
                Cơ sở dữ liệu
              </div>
              <CardTitle>Dữ liệu mới nhất và xuất file</CardTitle>
              <CardDescription>
                {data.summary.currentBatch
                  ? `Public hiện hành: ${data.summary.currentBatch.ky_du_lieu} · ${formatDateTime(data.summary.currentBatch.public_luc)}`
                  : "Chưa có dữ liệu public hiện hành."}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            {exportPeriod ? (
              <div className="grid gap-4">
                <form action="/admin/database" className="flex flex-wrap items-end gap-3">
                  <label className="grid gap-1.5 text-sm font-medium text-[var(--text)]">
                    Chọn kỳ dữ liệu
                    <div className="flex flex-wrap items-center gap-2">
                      {params?.ky_phi ? <input name="ky_phi" type="hidden" value={params.ky_phi} /> : null}
                      {params?.thang_da_dong ? (
                        <input name="thang_da_dong" type="hidden" value={params.thang_da_dong} />
                      ) : null}
                      <AutoSubmitMonthInput defaultValue={defaultExportMonth} />
                    </div>
                  </label>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4">
                  <div className="text-sm text-[var(--muted)]">
                    Kỳ xuất đang dùng: <b className="font-semibold text-[var(--text)]">{exportPeriodLabel}</b>
                    {!exportPeriodExists && requestedExportPeriod ? (
                      <span className="block mt-0.5 text-xs">· Chưa có batch public đúng tháng này, hệ thống đang dùng kỳ public gần nhất.</span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button asChild type="button" variant="outline">
                      <a href={`/api/export/fee-distribution-report?ky_phi=${encodeURIComponent(exportPeriod)}`}>
                        <FileSpreadsheet size={16} aria-hidden="true" className="mr-2" />
                        Xuất báo cáo tiến độ
                      </a>
                    </Button>
                    <Button asChild type="button" variant="outline">
                      <a href={`/api/export/monthly-fee-ledger?period=${encodeURIComponent(exportPeriod)}`}>
                        <FileSpreadsheet size={16} aria-hidden="true" className="mr-2" />
                        Xuất Excel dữ liệu tháng
                      </a>
                    </Button>
                    <Button asChild type="button" variant="default">
                      <a href={`/api/export/monthly-bank-statement?period=${encodeURIComponent(exportPeriod)}`}>
                        <FileText size={16} aria-hidden="true" className="mr-2" />
                        Xuất sao kê tháng này
                      </a>
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </section>

      <section className="mb-5">
        <AllPartialApartmentsCard apartments={feeOverview.allPartialApartments} />
      </section>

      <section className="mb-5">
        <FeeNoticeList
          options={feeOverview.exactPaidThroughOptions}
          selected={feeOverview.selectedNoticeGroup}
          selectedPeriod={data.summary.selectedFeePeriod}
        />
      </section>
    </AdminFrame>
  );
}
