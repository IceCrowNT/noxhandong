"use client";

import { ArrowDownWideNarrow } from "lucide-react";

export function AnnouncementSort({ oldestFirst }: { oldestFirst: boolean }) {
  return (
    <label className="flex items-center gap-1.5 text-sm font-medium">
      <ArrowDownWideNarrow size={17} aria-hidden="true" />
      <select
        aria-label="Sắp xếp thông báo"
        name="sort"
        defaultValue={oldestFirst ? "asc" : "desc"}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="h-10 cursor-pointer rounded-md bg-transparent pr-1 focus-visible:outline-[var(--accent)]"
      >
        <option value="desc">Mới nhất trước</option>
        <option value="asc">Cũ nhất trước</option>
      </select>
    </label>
  );
}
