"use client";

import type { ComponentProps } from "react";
import { CalendarDays, FileText } from "lucide-react";

import { AnnouncementDialog } from "@/components/resident/announcement-dialog";
import { formatVietnamDate } from "@/src/modules/shared/utils/date-time";

type AnnouncementRowProps = {
  item: ComponentProps<typeof AnnouncementDialog>["item"];
  latest: boolean;
};

export function AnnouncementRow({ item, latest }: AnnouncementRowProps) {
  return (
    <AnnouncementDialog item={item}>
      <button
        type="button"
        className={`group flex w-full flex-col gap-3 rounded-xl border p-3 text-left transition hover:border-[var(--accent)] focus-visible:outline-[var(--accent)] sm:flex-row sm:items-center sm:p-4 ${latest ? "border-[#b4d5ca] bg-[#ebf7f1]" : "border-[var(--line)] bg-white"}`}
      >
        <span className="hidden size-11 shrink-0 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] sm:grid">
          <FileText size={22} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <strong className="leading-snug [overflow-wrap:anywhere]">{item.tieu_de}</strong>
          {latest ? <span className="ml-2 inline-block rounded-full bg-[var(--accent)] px-2 py-0.5 align-middle text-xs font-semibold text-white">Mới nhất</span> : null}
          <span className="mt-1.5 flex items-center gap-1.5 text-sm text-[var(--muted)]">
            <CalendarDays size={15} aria-hidden="true" /> {formatVietnamDate(item.ngay_cong_khai)}
          </span>
        </span>
        <span className="shrink-0 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-center text-sm font-bold text-white group-hover:bg-[var(--accent-strong)]">
          Xem chi tiết
        </span>
      </button>
    </AnnouncementDialog>
  );
}
