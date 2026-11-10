import { prisma } from "@/src/modules/database";
import {
  parsePublicLookupInput,
  publicFeeDisplayText,
} from "@/src/modules/billing/fee-status";
import {
  extractCarryAmount,
  extractNumericPaidThrough,
  resolveRelativeMonth,
} from "@/src/modules/billing/paid-through";
import { normalizeApartmentCode } from "@/src/modules/shared/utils/text";
import type { Prisma } from "@prisma/client";

const MAX_SEARCH_LENGTH = 80;
const MAX_BULK_LOOKUP_LENGTH = 2000;
const RESULT_LIMIT = 20;
const BASE_YEAR = 2026;

export type ApartmentDashboardData = Awaited<ReturnType<typeof getApartmentDashboardData>>;

type BulkPaymentDetail = {
  id: number;
  amount: string | null;
  eventAt: string | null;
  sourceType: string;
  feePeriod: string;
  appliedMonth: string | null;
  content: string | null;
  transferer: string | null;
  bankReference: string | null;
  evidences: Array<{
    id: string;
    type: string;
    filePath: string | null;
    fileName: string | null;
    note: string | null;
    createdAt: string | null;
  }>;
};

function formatDecimal(value: { toString(): string } | null) {
  return value ? value.toString() : null;
}

function formatDate(value: Date | null | undefined) {
  return value ? value.toISOString() : null;
}

function jsonArray(value: unknown) {
  return Array.isArray(value) ? value.map(String) : [];
}

function publicPayloadText(payload: unknown, fallback: string | null) {
  return publicFeeDisplayText(payload, fallback);
}

function recordValue(value: unknown) {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function numericValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parsePeriod(period: string | null | undefined) {
  const match = String(period || "").match(/T\s*(\d{1,2})\s*[-/]\s*(\d{4})/i);
  if (!match) {
    return { month: 12, year: BASE_YEAR, label: period || "Kỳ hiện tại" };
  }

  return {
    month: Number(match[1]),
    year: Number(match[2]),
    label: `T${Number(match[1])}-${match[2]}`,
  };
}
function getOperationalCurrentPeriod() {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
  });
  const [yearText, monthText] = formatter.format(new Date()).split("-");
  const year = Number(yearText);
  const month = Number(monthText);

  return {
    month,
    year,
    label: `T${month}-${year}`,
  };
}

function monthKey(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function monthIndex(year: number, month: number) {
  return year * 12 + month - 1;
}

function monthFromAbsoluteIndex(index: number) {
  return {
    year: Math.floor(index / 12),
    month: (index % 12) + 1,
  };
}

function monthStartDate(year: number, month: number) {
  return new Date(`${year}-${String(month).padStart(2, "0")}-01T00:00:00+07:00`);
}

const vietnamMonthFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
});

function paymentMonthKey(value: Date) {
  return vietnamMonthFormatter.format(value);
}

function normalizeBulkLookupRange(value: string | undefined) {
  return value === "12" ? 12 : 6;
}

function buildBulkLookupMonths(range: number) {
  const currentPeriod = getOperationalCurrentPeriod();
  const endIndex = monthIndex(currentPeriod.year, currentPeriod.month);
  return Array.from({ length: range }, (_, offset) => {
    const item = monthFromAbsoluteIndex(endIndex - range + 1 + offset);
    return {
      key: monthKey(item.year, item.month),
      label: `T${item.month}/${item.year}`,
      month: item.month,
      year: item.year,
    };
  });
}

function parseBulkApartmentCodes(rawValue: string) {
  const rawInput = rawValue.trim().slice(0, MAX_BULK_LOOKUP_LENGTH);
  const tokens = rawInput
    .replace(/[,\n\r;|]+/g, " ")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
  const blockPattern = /^(L[1-9][A-C]?|LK[1-9]|LKV)$/i;
  const roomPattern = /^[1-9]\d{0,2}[A-Z]?$/i;
  const seen = new Set<string>();
  const codes: string[] = [];

  const pushCode = (value: string) => {
    const code = normalizeApartmentCode(value);
    if (!code || seen.has(code)) return;
    seen.add(code);
    codes.push(code);
  };

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index].replace(/[()[\]{}"'`]+/g, "");
    const nextToken = tokens[index + 1]?.replace(/[()[\]{}"'`]+/g, "");
    if (blockPattern.test(token) && nextToken && roomPattern.test(nextToken)) {
      pushCode(`${token}${nextToken}`);
      index += 1;
      continue;
    }
    pushCode(token);
  }

  return { rawInput, codes };
}

function paymentEventDate(history: {
  ngay_tao: Date;
  giao_dich_ngan_hang: { ngay_giao_dich: Date | null } | null;
  bo_sung_qua_khu: { ngay_giao_dich_goc: Date | null } | null;
}) {
  return history.giao_dich_ngan_hang?.ngay_giao_dich || history.bo_sung_qua_khu?.ngay_giao_dich_goc || history.ngay_tao;
}

async function getBulkApartmentPaymentLookup(rawValue: string | undefined, requestedRange: string | undefined) {
  const monthRange = normalizeBulkLookupRange(requestedRange);
  const months = buildBulkLookupMonths(monthRange);
  const { rawInput, codes } = parseBulkApartmentCodes(rawValue || "");
  const firstMonth = months[0];
  const lastMonth = months[months.length - 1];
  const fromDate = monthStartDate(firstMonth.year, firstMonth.month);
  const toDate = monthStartDate(lastMonth.month === 12 ? lastMonth.year + 1 : lastMonth.year, lastMonth.month === 12 ? 1 : lastMonth.month + 1);

  if (!codes.length) {
    return {
      rawInput,
      monthRange,
      months,
      parsedCodes: [],
      missingCodes: [],
      rows: [],
    };
  }

  const apartments = await prisma.canHo.findMany({
    where: { ma_can: { in: codes } },
    select: {
      id: true,
      ma_can: true,
      trang_thai_phi_public: {
        where: {
          batch: { la_batch_public_hien_hanh: true },
        },
        orderBy: { ngay_tao: "desc" },
        take: 1,
        select: {
          thang_da_dong_den_hien_tai: true,
          payload_public_json: true,
        },
      },
    },
  });

  const apartmentByCode = new Map(apartments.map((apartment) => [apartment.ma_can, apartment]));
  const apartmentById = new Map(apartments.map((apartment) => [apartment.id, apartment.ma_can]));
  const missingCodes = codes.filter((code) => !apartmentByCode.has(code));
  const monthlyPayments = new Map<
    string,
    Map<
      string,
      BulkPaymentDetail[]
    >
  >();

  const histories = apartments.length
    ? await prisma.lichSuDongPhiCanHo.findMany({
        where: {
          can_ho_id: { in: apartments.map((apartment) => apartment.id) },
        },
        orderBy: [{ ngay_tao: "asc" }, { id: "asc" }],
        select: {
          id: true,
          can_ho_id: true,
          ky_du_lieu: true,
          thang_ap_dung: true,
          loai_nguon: true,
          so_tien: true,
          ghi_chu: true,
          ngay_tao: true,
          giao_dich_ngan_hang: {
            select: {
              id: true,
              ngay_giao_dich: true,
              noi_dung_goc: true,
              tham_chieu_ngan_hang: true,
              ten_nguoi_chuyen: true,
              chung_tu_doi_soat: {
                orderBy: { ngay_tao: "desc" },
                take: 5,
                select: {
                  id: true,
                  loai_chung_tu: true,
                  duong_dan_file: true,
                  ten_file_goc: true,
                  ghi_chu: true,
                  ngay_tao: true,
                },
              },
            },
          },
          bo_sung_qua_khu: {
            select: {
              id: true,
              loai_bang_chung: true,
              duong_dan_file: true,
              ten_file_goc: true,
              noi_dung_xac_minh: true,
              ghi_chu_noi_bo: true,
              ngay_giao_dich_goc: true,
              ngay_tao: true,
            },
          },
        },
      })
    : [];

  for (const history of histories) {
    const eventDate = paymentEventDate(history);
    if (eventDate < fromDate || eventDate >= toDate) continue;
    if (Number(history.so_tien) <= 0) continue;

    const code = apartmentById.get(history.can_ho_id);
    if (!code) continue;
    const key = paymentMonthKey(eventDate);
    const byMonth = monthlyPayments.get(code) || new Map<string, BulkPaymentDetail[]>();
    const bankEvidences =
      history.giao_dich_ngan_hang?.chung_tu_doi_soat.map((evidence) => ({
        id: `bank-${evidence.id}`,
        type: evidence.loai_chung_tu,
        filePath: evidence.duong_dan_file,
        fileName: evidence.ten_file_goc,
        note: evidence.ghi_chu,
        createdAt: formatDate(evidence.ngay_tao),
      })) || [];
    const supplementEvidence = history.bo_sung_qua_khu
      ? [
          {
            id: `supplement-${history.bo_sung_qua_khu.id}`,
            type: history.bo_sung_qua_khu.loai_bang_chung,
            filePath: history.bo_sung_qua_khu.duong_dan_file,
            fileName: history.bo_sung_qua_khu.ten_file_goc,
            note: history.bo_sung_qua_khu.noi_dung_xac_minh || history.bo_sung_qua_khu.ghi_chu_noi_bo,
            createdAt: formatDate(history.bo_sung_qua_khu.ngay_tao),
          },
        ]
      : [];
    byMonth.set(key, [
      ...(byMonth.get(key) || []),
      {
        id: history.id,
        amount: formatDecimal(history.so_tien),
        eventAt: formatDate(eventDate),
        sourceType: history.loai_nguon,
        feePeriod: history.ky_du_lieu,
        appliedMonth: history.thang_ap_dung,
        content:
          history.giao_dich_ngan_hang?.noi_dung_goc ||
          history.bo_sung_qua_khu?.noi_dung_xac_minh ||
          history.ghi_chu ||
          null,
        transferer: history.giao_dich_ngan_hang?.ten_nguoi_chuyen || null,
        bankReference: history.giao_dich_ngan_hang?.tham_chieu_ngan_hang || null,
        evidences: [...bankEvidences, ...supplementEvidence],
      },
    ]);
    monthlyPayments.set(code, byMonth);
  }

  return {
    rawInput,
    monthRange,
    months,
    parsedCodes: codes,
    missingCodes,
    rows: codes
      .filter((code) => apartmentByCode.has(code))
      .map((code) => {
        const apartment = apartmentByCode.get(code)!;
        const feeStatus = apartment.trang_thai_phi_public[0] ?? null;
        const byMonth = monthlyPayments.get(code) || new Map<string, BulkPaymentDetail[]>();
        return {
          ma_can: code,
          paymentsByMonth: Object.fromEntries(months.map((month) => [month.key, byMonth.get(month.key) || []])),
          paidThrough: feeStatus
            ? publicPayloadText(feeStatus.payload_public_json, feeStatus.thang_da_dong_den_hien_tai)
            : null,
        };
      }),
  };
}

function internalMonthLabel(monthIndex: number) {
  const month = (((monthIndex - 1) % 12) + 12) % 12 + 1;
  const year = BASE_YEAR + Math.floor((monthIndex - 1) / 12);
  return `tháng ${month}/${year}`;
}

function monthFromIndex(monthIndex: number) {
  return {
    month: (((monthIndex - 1) % 12) + 12) % 12 + 1,
    year: BASE_YEAR + Math.floor((monthIndex - 1) / 12),
  };
}

function noticePeriodAfterPaidThrough(month: number, year: number) {
  const startIndex = year * 12 + month;
  const endIndex = startIndex + 5;
  const startMonth = (startIndex % 12) + 1;
  const startYear = Math.floor(startIndex / 12);
  const endMonth = (endIndex % 12) + 1;
  const endYear = Math.floor(endIndex / 12);
  return {
    label: `T${startMonth}/${startYear} - T${endMonth}/${endYear}`,
    startMonth,
    startYear,
    endMonth,
    endYear,
  };
}

function extractPaidThrough(payload: unknown, fallback: string | null) {
  const payloadRecord = recordValue(payload);
  const paidThrough = recordValue(payloadRecord?.paidThrough);
  const numericMonth = extractNumericPaidThrough(payload, fallback);

  const flooredMonth = numericMonth === null ? null : Math.floor(numericMonth);
  const resolvedMonth = numericValue(paidThrough?.resolvedMonth);
  const resolvedYear = numericValue(paidThrough?.resolvedYear);
  const isPartialPayment =
    paidThrough?.isPartialPayment === true ||
    payloadRecord?.isPartialPayment === true ||
    (numericMonth !== null && !Number.isInteger(numericMonth));
  const displayText = stringValue(payloadRecord?.publicDisplayText) || stringValue(paidThrough?.displayText);

  if (flooredMonth === null) {
    return {
      numericMonth,
      flooredMonth,
      resolvedMonth: null,
      resolvedYear: null,
      isPartialPayment,
      label: "Chưa có dữ liệu",
      displayText,
      sortKey: -9999,
    };
  }

  const resolved = resolveRelativeMonth(flooredMonth);
  const monthForLabel = resolvedMonth ?? resolved.month;
  const yearForLabel = resolvedYear ?? resolved.year;

  return {
    numericMonth,
    flooredMonth,
    resolvedMonth: monthForLabel,
    resolvedYear: yearForLabel,
    isPartialPayment,
    label: `Hết tháng ${monthForLabel}/${yearForLabel}`,
    displayText,
    sortKey: yearForLabel * 100 + monthForLabel,
  };
}

async function getFeeOverview(
  currentBatchId: number | null,
  currentPeriodLabel: string | null | undefined,
  requestedPaidThrough?: string,
) {
  const operationalCurrentPeriod = getOperationalCurrentPeriod();

  if (!currentBatchId) {
    const currentPeriod = operationalCurrentPeriod;
    const powerCutSoonMonth = currentPeriod.month - 4;
    return {
      currentPeriod,
      sourcePeriod: parsePeriod(currentPeriodLabel),
      powerCutPolicy: {
        soonPaidThroughLabel: internalMonthLabel(powerCutSoonMonth),
        overdueFromLabel: internalMonthLabel(powerCutSoonMonth + 1),
      },
      total: 0,
      completedCount: 0,
      notCompletedCount: 0,
      noDataCount: 0,
      partialRoundedCount: 0,
      completionPercent: 0,
      distribution: [],
      exactPaidThroughOptions: [],
      selectedNoticeGroup: null,
      attentionRows: [],
      allPartialApartments: [],
    };
  }

  const currentPeriod = operationalCurrentPeriod;
  const sourcePeriod = parsePeriod(currentPeriodLabel);
  const powerCutSoonMonth = currentPeriod.month - 4;
  const feeRows = await prisma.trangThaiPhiCanHoPublic.findMany({
    where: { batch_id: currentBatchId },
    select: {
      ma_can: true,
      thang_da_dong_den_hien_tai: true,
      payload_public_json: true,
      can_ho: {
        select: {
          ma_lo: true,
          toa_lo_goc: true,
          loai_can: true,
          chu_ho_ten_goc: true,
        },
      },
    },
  });

  const exactPaidThroughCounts = new Map<
    number,
    { label: string; count: number; sortKey: number }
  >();
  const attentionRows: Array<{
    ma_can: string;
    label: string;
    displayText: string;
    kind: "POWER_CUT" | "POWER_CUT_SOON";
  }> = [];
  const exactPaidThroughGroups = new Map<
    string,
    {
      key: string;
      label: string;
      month: number;
      year: number;
      apartments: Array<{
        code: string;
        lot: string;
        remainderAmount: number;
        missingAmount: number;
        unitFee: number;
        chuHo: string | null;
      }>;
    }
  >();
  const allPartialApartments: Array<{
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
  }> = [];
  const parsedFeeRows: Array<{
    maCan: string;
    paidThroughMonthIndex: number | null;
    displayText: string;
  }> = [];

  let completedCount = 0;
  let noDataCount = 0;
  let partialRoundedCount = 0;
  for (const row of feeRows) {
    const paidThrough = extractPaidThrough(row.payload_public_json, row.thang_da_dong_den_hien_tai);
    const monthIndex = paidThrough.flooredMonth;
    const isCompleted = monthIndex !== null && monthIndex >= (currentPeriod.year - BASE_YEAR) * 12 + currentPeriod.month;
    parsedFeeRows.push({
      maCan: row.ma_can,
      paidThroughMonthIndex: monthIndex,
      displayText: paidThrough.displayText || paidThrough.label,
    });

    if (isCompleted) completedCount += 1;
    if (monthIndex === null) noDataCount += 1;
    if (paidThrough.isPartialPayment) partialRoundedCount += 1;

    const payloadRecord = recordValue(row.payload_public_json);
    const unitFee =
      numericValue(payloadRecord?.unitFee) ?? (row.can_ho.loai_can === "LIEN_KE" ? 200000 : 250000);
    const remainderAmount = extractCarryAmount(row.payload_public_json);
    const missingAmount =
      remainderAmount > 0 && unitFee > remainderAmount ? unitFee - remainderAmount : 0;

    if (remainderAmount > 0) {
      let targetMonthLabel = "";
      if (paidThrough.resolvedMonth !== null && paidThrough.resolvedYear !== null) {
        const nextM = paidThrough.resolvedMonth === 12 ? 1 : paidThrough.resolvedMonth + 1;
        const nextY =
          paidThrough.resolvedMonth === 12
            ? paidThrough.resolvedYear + 1
            : paidThrough.resolvedYear;
        targetMonthLabel = `tháng ${nextM}/${nextY}`;
      }
      allPartialApartments.push({
        code: row.ma_can,
        lot: row.can_ho.toa_lo_goc || row.can_ho.ma_lo || "Chưa xác định",
        chuHo: row.can_ho.chu_ho_ten_goc,
        paidThroughText: paidThrough.displayText || paidThrough.label,
        resolvedMonth: paidThrough.resolvedMonth,
        resolvedYear: paidThrough.resolvedYear,
        remainderAmount,
        unitFee,
        missingAmount,
        targetMonthLabel,
      });
    }

    if (monthIndex !== null) {
      const existing = exactPaidThroughCounts.get(monthIndex);
      exactPaidThroughCounts.set(monthIndex, {
        label: paidThrough.label,
        count: (existing?.count || 0) + 1,
        sortKey: paidThrough.sortKey,
      });
    }

    if (
      paidThrough.resolvedMonth !== null &&
      paidThrough.resolvedYear !== null
    ) {
      const exactKey = `${paidThrough.resolvedYear}-${String(paidThrough.resolvedMonth).padStart(2, "0")}`;
      const exactGroup = exactPaidThroughGroups.get(exactKey) || {
        key: exactKey,
        label: paidThrough.label,
        month: paidThrough.resolvedMonth,
        year: paidThrough.resolvedYear,
        apartments: [],
      };
      exactGroup.apartments.push({
        code: row.ma_can,
        lot: row.can_ho.toa_lo_goc || row.can_ho.ma_lo || "Chưa xác định",
        remainderAmount,
        missingAmount,
        unitFee,
        chuHo: row.can_ho.chu_ho_ten_goc,
      });
      exactPaidThroughGroups.set(exactKey, exactGroup);
    }

    if (monthIndex !== null && monthIndex === powerCutSoonMonth) {
      attentionRows.push({
        ma_can: row.ma_can,
        label: "Cắt tháng này",
        displayText: `${paidThrough.displayText || paidThrough.label}. Chậm phí từ ${internalMonthLabel(powerCutSoonMonth + 1)}.`,
        kind: "POWER_CUT_SOON",
      });
    } else if (monthIndex === null || monthIndex < powerCutSoonMonth) {
      attentionRows.push({
        ma_can: row.ma_can,
        label: "Đã cắt điện",
        displayText:
          monthIndex === null
            ? "Chưa có mốc tháng đã đóng trong dữ liệu public."
            : `${paidThrough.displayText || paidThrough.label}. Đóng thiếu trước ngưỡng cắt tháng này.`,
        kind: "POWER_CUT",
      });
    }
  }

  const total = feeRows.length;
  const notCompletedCount = Math.max(total - completedCount - noDataCount, 0);
  const currentMonthIndex = (currentPeriod.year - BASE_YEAR) * 12 + currentPeriod.month;
  const distribution: Array<{
    label: string;
    count?: number;
    paidLabel?: string;
    unpaidLabel?: string;
    completedCount?: number;
    missingCount?: number;
    sortKey: number;
    isCurrentOrLater: boolean;
  }> = [];

  if (completedCount > 0) {
    distribution.push({
      label: `Đã đóng hết ${internalMonthLabel(currentMonthIndex)} trở lên`,
      count: completedCount,
      sortKey: 999999,
      isCurrentOrLater: true,
    });
  }

  const monthIndexesBeforeCurrent = [...exactPaidThroughCounts.keys()]
    .filter((monthIndex) => monthIndex < currentMonthIndex)
    .sort((a, b) => b - a);
  const thresholdIndexes = new Set<number>();
  if (notCompletedCount > 0 || noDataCount > 0) {
    thresholdIndexes.add(currentMonthIndex - 1);
  }
  for (const monthIndex of monthIndexesBeforeCurrent) {
    thresholdIndexes.add(monthIndex);
  }

  let previousThresholdCount: number | null = null;
  [...thresholdIndexes]
    .sort((a, b) => b - a)
    .forEach((threshold) => {
      const count =
        noDataCount +
        [...exactPaidThroughCounts.entries()].reduce(
          (sum, [monthIndex, item]) => (monthIndex <= threshold ? sum + item.count : sum),
          0,
        );
      if (count === 0 || count === previousThresholdCount) return;
      previousThresholdCount = count;
      distribution.push({
        label: `Chưa đóng hết ${internalMonthLabel(threshold)}`,
        count,
        sortKey: threshold,
        isCurrentOrLater: false,
      });
    });

  const feeReportDistribution = [currentMonthIndex, ...monthIndexesBeforeCurrent.map((monthIndex) => monthIndex + 1)]
    .filter((monthIndex, index, array) => array.indexOf(monthIndex) === index)
    .sort((a, b) => b - a)
    .map((feeMonthIndex) => {
      const paid = monthFromIndex(feeMonthIndex);
      const missingCount =
        noDataCount +
        [...exactPaidThroughCounts.entries()].reduce(
          (sum, [paidThroughMonthIndex, item]) =>
            paidThroughMonthIndex < feeMonthIndex ? sum + item.count : sum,
          0,
        );
      const completedForFeeMonth = Math.max(total - missingCount, 0);
      const missingApartments = parsedFeeRows
        .filter((row) => row.paidThroughMonthIndex === null || row.paidThroughMonthIndex < feeMonthIndex)
        .sort((a, b) => a.maCan.localeCompare(b.maCan, "vi-VN", { numeric: true }))
        .map((row) => ({
          maCan: row.maCan,
          displayText: row.displayText,
        }));
      return {
        label: `Thu phí tháng ${paid.month}.${paid.year}`,
        paidLabel: `đã đóng phí T${paid.month}/${paid.year}`,
        unpaidLabel: `chưa đóng phí T${paid.month}/${paid.year}`,
        completedCount: completedForFeeMonth,
        missingCount,
        missingApartments,
        sortKey: feeMonthIndex,
        isCurrentOrLater: feeMonthIndex >= currentMonthIndex,
      };
    })
    .filter((item, index, array) => {
      if (item.completedCount === 0 && item.missingCount === 0) return false;
      const previous = array[index - 1];
      return !previous || previous.completedCount !== item.completedCount || previous.missingCount !== item.missingCount;
    });

  const exactPaidThroughOptions = [...exactPaidThroughGroups.values()]
    .sort((a, b) => b.year - a.year || b.month - a.month)
    .map((group) => ({
      key: group.key,
      label: group.label,
      count: group.apartments.length,
    }));
  const defaultTargetMonth = currentPeriod.month === 1 ? 12 : currentPeriod.month - 1;
  const defaultTargetYear = currentPeriod.month === 1 ? currentPeriod.year - 1 : currentPeriod.year;
  const defaultTargetKey = `${defaultTargetYear}-${String(defaultTargetMonth).padStart(2, "0")}`;

  const selectedExactGroup =
    exactPaidThroughGroups.get(requestedPaidThrough || "") ||
    exactPaidThroughGroups.get(defaultTargetKey) ||
    exactPaidThroughGroups.values().next().value ||
    null;

  return {
    currentPeriod,
    sourcePeriod,
    powerCutPolicy: {
      soonPaidThroughLabel: internalMonthLabel(powerCutSoonMonth),
      overdueFromLabel: internalMonthLabel(powerCutSoonMonth + 1),
    },
    total,
    completedCount,
    notCompletedCount,
    noDataCount,
    partialRoundedCount,
    completionPercent: total ? Math.round((completedCount / total) * 100) : 0,
    distribution: feeReportDistribution.map((item) => ({
      ...item,
      completedPercent: total ? Math.round((item.completedCount / total) * 100) : 0,
      missingPercent: total ? Math.round((item.missingCount / total) * 100) : 0,
    })),
    exactPaidThroughOptions,
    selectedNoticeGroup: selectedExactGroup
      ? {
          key: selectedExactGroup.key,
          label: selectedExactGroup.label,
          count: selectedExactGroup.apartments.length,
          apartmentGroups: Object.entries(
            selectedExactGroup.apartments.reduce<
              Record<
                string,
                Array<{
                  code: string;
                  remainderAmount: number;
                  missingAmount: number;
                  unitFee: number;
                  chuHo: string | null;
                }>
              >
            >((groups, apartment) => {
              groups[apartment.lot] ||= [];
              groups[apartment.lot].push(apartment);
              return groups;
            }, {}),
          )
            .sort(([left], [right]) => left.localeCompare(right, "vi-VN", { numeric: true }))
            .map(([lot, apts]) => ({
              lot,
              apartments: apts.sort((a, b) => a.code.localeCompare(b.code, "vi-VN", { numeric: true })),
              apartmentCodes: apts.map((a) => a.code).sort((a, b) => a.localeCompare(b, "vi-VN", { numeric: true })),
            })),
          partialApartments: selectedExactGroup.apartments
            .filter((a) => a.remainderAmount > 0)
            .map((a) => ({
              code: a.code,
              lot: a.lot,
              chuHo: a.chuHo,
              remainderAmount: a.remainderAmount,
              missingAmount: a.missingAmount,
              unitFee: a.unitFee,
            }))
            .sort((a, b) => a.code.localeCompare(b.code, "vi-VN", { numeric: true })),
          noticePeriod: {
            ...noticePeriodAfterPaidThrough(selectedExactGroup.month, selectedExactGroup.year),
            paidThrough: `${selectedExactGroup.year}-${String(selectedExactGroup.month).padStart(2, "0")}`,
          },
        }
      : null,
    allPartialApartments: allPartialApartments.sort((a, b) =>
      a.code.localeCompare(b.code, "vi-VN", { numeric: true }),
    ),
    attentionRows: attentionRows.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "POWER_CUT_SOON" ? -1 : 1;
      return a.ma_can.localeCompare(b.ma_can, "vi-VN", { numeric: true });
    }),
  };
}

function normalizeSearchCandidates(rawQuery: string) {
  const query = rawQuery.trim().slice(0, MAX_SEARCH_LENGTH);
  if (!query) {
    return {
      query,
      candidates: [],
      searchText: "",
      parseMessage: null,
    };
  }

  const parsed = parsePublicLookupInput(query);
  return {
    query,
    candidates: parsed.candidates,
    searchText: query.toUpperCase(),
    parseMessage: parsed.ok ? null : parsed.message,
  };
}

export async function getApartmentDashboardData(
  rawQuery: string,
  requestedFeePeriod?: string,
  requestedPaidThrough?: string,
  rawBulkLookup?: string,
  requestedBulkRange?: string,
) {
  const { query, candidates, searchText, parseMessage } = normalizeSearchCandidates(rawQuery);

  const [
    totalApartments,
    apartmentTypes,
    contactReviewCount,
    approvedContactCount,
    currentBatch,
    publishedFeeBatches,
    latestImports,
    transactionReviewStats,
    transactionParseStats,
  ] = await Promise.all([
    prisma.canHo.count(),
    prisma.canHo.groupBy({
      by: ["loai_can"],
      _count: { _all: true },
      orderBy: { loai_can: "asc" },
    }),
    prisma.ungVienLienHeCanHo.count({
      where: {
        OR: [{ co_can_ra_soat: true }, { trang_thai_duyet: "CHUA_DUYET" }],
      },
    }),
    prisma.lienHeCanHo.count(),
    prisma.batchTrangThaiPhiPublic.findFirst({
      where: { la_batch_public_hien_hanh: true },
      orderBy: { public_luc: "desc" },
      select: {
        id: true,
        ky_du_lieu: true,
        ten_file_nguon: true,
        tong_so_can: true,
        public_luc: true,
        trang_thai: true,
      },
    }),
    prisma.batchTrangThaiPhiPublic.findMany({
      where: { trang_thai: "DA_PUBLIC" },
      orderBy: [{ public_luc: "desc" }, { id: "desc" }],
      distinct: ["ky_du_lieu"],
      select: {
        id: true,
        ky_du_lieu: true,
        public_luc: true,
        la_batch_public_hien_hanh: true,
      },
    }),
    prisma.loNhapDuLieu.findMany({
      orderBy: { thoi_diem_nhap: "desc" },
      take: 8,
      select: {
        id: true,
        loai_nguon: true,
        ten_file: true,
        so_dong: true,
        trang_thai: true,
        thoi_diem_nhap: true,
      },
    }),
    prisma.giaoDichNganHang.groupBy({
      by: ["trang_thai_duyet"],
      _count: { _all: true },
    }),
    prisma.giaoDichNganHang.groupBy({
      by: ["trang_thai_khop"],
      _count: { _all: true },
      where: { trang_thai_khop: { not: null } },
    }),
  ]);

  const selectedFeeBatch =
    publishedFeeBatches.find((batch) => batch.ky_du_lieu === requestedFeePeriod) ||
    publishedFeeBatches.find((batch) => batch.la_batch_public_hien_hanh) ||
    publishedFeeBatches[0] ||
    null;
  const feeOverview = await getFeeOverview(
    currentBatch?.id ?? null,
    currentBatch?.ky_du_lieu,
    requestedPaidThrough,
  );
  const distributionOverview =
    selectedFeeBatch?.id === currentBatch?.id
      ? feeOverview
      : await getFeeOverview(
          selectedFeeBatch?.id ?? null,
          selectedFeeBatch?.ky_du_lieu,
          requestedPaidThrough,
        );

  const searchWhere: Prisma.CanHoWhereInput[] = [{ ma_can: { contains: searchText } }];
  if (candidates.length) {
    searchWhere.unshift({ ma_can: { in: candidates } });
  }

  const searchResults = query
    ? await prisma.canHo.findMany({
        where: { OR: searchWhere },
        orderBy: { ma_can: "asc" },
        take: RESULT_LIMIT,
        select: {
          id: true,
          ma_can: true,
          loai_can: true,
          ma_lo: true,
          ma_so: true,
          chu_ho_ten_goc: true,
          trang_thai_su_dung_goc: true,
          tinh_trang_goc: true,
        },
      })
    : [];

  const selectedApartment =
    searchResults.length === 1
      ? await getApartmentDetail(searchResults[0].id)
      : candidates.length
        ? await prisma.canHo
            .findFirst({
              where: { ma_can: { in: candidates } },
              select: { id: true },
            })
            .then((apartment) => (apartment ? getApartmentDetail(apartment.id) : null))
        : null;
  const bulkLookup = await getBulkApartmentPaymentLookup(rawBulkLookup, requestedBulkRange);

  return {
    summary: {
      totalApartments,
      apartmentTypes: apartmentTypes.map((item) => ({
        type: item.loai_can,
        count: item._count._all,
      })),
      contactReviewCount,
      approvedContactCount,
      currentBatch: currentBatch
        ? {
            ...currentBatch,
            public_luc: formatDate(currentBatch.public_luc),
          }
        : null,
      feeOverview,
      distributionOverview,
      selectedFeePeriod: selectedFeeBatch?.ky_du_lieu || null,
      publishedFeePeriods: publishedFeeBatches.map((batch) => ({
        id: batch.id,
        period: batch.ky_du_lieu,
        publicAt: formatDate(batch.public_luc),
        isCurrent: batch.la_batch_public_hien_hanh,
      })),
      transactionReviewStats: transactionReviewStats.map((item) => ({
        status: item.trang_thai_duyet,
        count: item._count._all,
      })),
      transactionParseStats: transactionParseStats.map((item) => ({
        status: item.trang_thai_khop || "CHUA_CO_KET_QUA_PARSE",
        count: item._count._all,
      })),
    },
    latestImports: latestImports.map((item) => ({
      ...item,
      thoi_diem_nhap: formatDate(item.thoi_diem_nhap),
    })),
    search: {
      query,
      candidates,
      parseMessage,
      resultLimit: RESULT_LIMIT,
      results: searchResults,
      selectedApartment,
    },
    bulkLookup,
  };
}

async function getApartmentDetail(apartmentId: number) {
  const apartment = await prisma.canHo.findUnique({
    where: { id: apartmentId },
    select: {
      id: true,
      ma_can: true,
      loai_can: true,
      ma_lo: true,
      ma_so: true,
      dien_tich_m2: true,
      toa_lo_goc: true,
      loai_hinh_goc: true,
      chu_ho_ten_goc: true,
      trang_thai_su_dung_goc: true,
      tinh_trang_goc: true,
      trang_thai: true,
      ghi_chu: true,
      lien_he: {
        orderBy: [{ la_lien_he_chinh: "desc" }, { thu_tu_uu_tien: "asc" }, { id: "asc" }],
        take: 10,
        select: {
          id: true,
          ten_hien_thi: true,
          so_dien_thoai: true,
          la_lien_he_chinh: true,
          nhan_thong_bao: true,
          vai_tro_lien_he: true,
          trang_thai_lien_he: true,
          co_can_ra_soat: true,
          ghi_chu: true,
        },
      },
      trang_thai_phi_public: {
        where: {
          batch: { la_batch_public_hien_hanh: true },
        },
        orderBy: { ngay_tao: "desc" },
        take: 1,
        select: {
          ma_can: true,
          thang_da_dong_den_hien_tai: true,
          ky_du_lieu: true,
          ghi_chu_public: true,
          payload_public_json: true,
          ngay_tao: true,
          batch: {
            select: {
              id: true,
              ky_du_lieu: true,
              public_luc: true,
              ten_file_nguon: true,
            },
          },
        },
      },
      lich_su_dong_phi: {
        orderBy: { ngay_tao: "desc" },
        take: 5,
        select: {
          id: true,
          ky_du_lieu: true,
          thang_ap_dung: true,
          so_tien: true,
          loai_nguon: true,
          ghi_chu: true,
          ngay_tao: true,
          batch_phi_public_id: true,
          giao_dich_ngan_hang: {
            select: {
              id: true,
              ngay_giao_dich: true,
              so_tien: true,
              noi_dung_goc: true,
              tham_chieu_ngan_hang: true,
              ten_nguoi_chuyen: true,
              lo_nhap_du_lieu: {
                select: {
                  id: true,
                  ten_file: true,
                  loai_nguon: true,
                },
              },
              chung_tu_doi_soat: {
                orderBy: { ngay_tao: "desc" },
                take: 3,
                select: {
                  id: true,
                  loai_chung_tu: true,
                  duong_dan_file: true,
                  ten_file_goc: true,
                  ghi_chu: true,
                  ngay_tao: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!apartment) {
    return null;
  }

  const candidates = await prisma.ungVienLienHeCanHo.findMany({
    where: { ma_can: apartment.ma_can },
    orderBy: [
      { co_can_ra_soat: "desc" },
      { trang_thai_duyet: "asc" },
      { thu_tu_nguon: "asc" },
      { id: "asc" },
    ],
    take: 20,
    select: {
      id: true,
      ten_chu_ho_goc: true,
      thong_tin_cu_dan_goc: true,
      ten_hien_thi_parse: true,
      so_dien_thoai_parse: true,
      ten_nguoi_su_dung_goc: true,
      so_dien_thoai_goc: true,
      thong_tin_phu_goc: true,
      ghi_chu_goc: true,
      co_can_ra_soat: true,
      ly_do_ra_soat: true,
      flags_json: true,
      ghi_chu_nghiep_vu: true,
      trang_thai_duyet: true,
    },
  });
  const evidenceNeededTransactions = await prisma.giaoDichNganHang.findMany({
    where: {
      trang_thai_duyet: "DA_RA_SOAT",
      OR: [
        { ma_can_duoc_chon: apartment.ma_can },
        { ma_can_parse: apartment.ma_can },
        { ung_vien_khop: { some: { ma_can: apartment.ma_can } } },
      ],
    },
    orderBy: [{ ngay_giao_dich: "desc" }, { id: "desc" }],
    take: 10,
    select: {
      id: true,
      ngay_giao_dich: true,
      so_tien: true,
      noi_dung_goc: true,
      ten_nguoi_chuyen: true,
      tham_chieu_ngan_hang: true,
      ma_can_parse: true,
      ma_can_duoc_chon: true,
      ghi_chu_duyet: true,
      do_tin_cay: true,
      chung_tu_doi_soat: {
        orderBy: { ngay_tao: "desc" },
        take: 3,
        select: {
          id: true,
          loai_chung_tu: true,
          duong_dan_file: true,
          ten_file_goc: true,
          ghi_chu: true,
          ngay_tao: true,
        },
      },
    },
  });

  const feeStatus = apartment.trang_thai_phi_public[0] ?? null;

  return {
    ...apartment,
    dien_tich_m2: formatDecimal(apartment.dien_tich_m2),
    trang_thai_phi_public: undefined,
    lich_su_dong_phi: undefined,
    currentFeeStatus: feeStatus
      ? {
          ma_can: feeStatus.ma_can,
          thang_da_dong_den_hien_tai: feeStatus.thang_da_dong_den_hien_tai,
          ky_du_lieu: feeStatus.ky_du_lieu,
          ghi_chu_public: feeStatus.ghi_chu_public,
          display_text: publicPayloadText(
            feeStatus.payload_public_json,
            feeStatus.thang_da_dong_den_hien_tai
          ),
          ngay_tao: formatDate(feeStatus.ngay_tao),
          batch: {
            ...feeStatus.batch,
            public_luc: formatDate(feeStatus.batch.public_luc),
          },
        }
      : null,
    latestPaymentHistory: apartment.lich_su_dong_phi.map((history) => ({
      id: history.id,
      ky_du_lieu: history.ky_du_lieu,
      thang_ap_dung: history.thang_ap_dung,
      so_tien: formatDecimal(history.so_tien),
      loai_nguon: history.loai_nguon,
      ghi_chu: history.ghi_chu,
      ngay_tao: formatDate(history.ngay_tao),
      batch_phi_public_id: history.batch_phi_public_id,
      giao_dich_ngan_hang: history.giao_dich_ngan_hang
        ? {
            ...history.giao_dich_ngan_hang,
            ngay_giao_dich: formatDate(history.giao_dich_ngan_hang.ngay_giao_dich),
            so_tien: formatDecimal(history.giao_dich_ngan_hang.so_tien),
            chung_tu_doi_soat: history.giao_dich_ngan_hang.chung_tu_doi_soat.map((item) => ({
              ...item,
              ngay_tao: formatDate(item.ngay_tao),
            })),
          }
        : null,
    })),
    contactCandidates: candidates.map((candidate) => ({
      ...candidate,
      flags: jsonArray(candidate.flags_json),
      flags_json: undefined,
    })),
    evidenceNeededTransactions: evidenceNeededTransactions.map((transaction) => ({
      ...transaction,
      ngay_giao_dich: formatDate(transaction.ngay_giao_dich),
      so_tien: formatDecimal(transaction.so_tien),
      do_tin_cay: formatDecimal(transaction.do_tin_cay),
      chung_tu_doi_soat: transaction.chung_tu_doi_soat.map((item) => ({
        ...item,
        ngay_tao: formatDate(item.ngay_tao),
      })),
    })),
  };
}


