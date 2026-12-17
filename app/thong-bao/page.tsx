import Link from "next/link";
import { ArrowLeft, Bell, ChevronLeft, ChevronRight, Search } from "lucide-react";

import { PublicBackground } from "@/components/resident/public-background";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getPublicAnnouncements } from "@/src/modules/announcements/public";
import { VIETNAM_TIME_ZONE } from "@/src/modules/shared/utils/date-time";
import { normalizeHeader } from "@/src/modules/shared/utils/text";
import { AnnouncementRow } from "./announcement-row";
import { AnnouncementSort } from "./announcement-sort";

export const metadata = { title: "Tất cả thông báo | BQT An Đồng" };

const PAGE_SIZE = 10;
const monthFormat = new Intl.DateTimeFormat("en", { month: "numeric", timeZone: VIETNAM_TIME_ZONE });
const yearFormat = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: VIETNAM_TIME_ZONE });
const selectClass = "h-11 w-full rounded-lg border border-[var(--line)] bg-white px-2 font-normal shadow-sm focus-visible:outline-[var(--accent)]";

type SearchParams = Record<string, string | string[] | undefined>;

function readParam(value: SearchParams[string]) {
  return typeof value === "string" ? value.trim() : "";
}

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [params, announcements] = await Promise.all([searchParams, getPublicAnnouncements()]);
  const keyword = readParam(params.q).slice(0, 150);
  const search = normalizeHeader(keyword);
  const oldestFirst = params.sort === "asc";
  const monthNumber = Number(readParam(params.thang));
  const month = Number.isInteger(monthNumber) && monthNumber >= 1 && monthNumber <= 12 ? String(monthNumber) : "";
  const requestedYear = readParam(params.nam);
  const year = /^\d{4}$/.test(requestedYear) ? requestedYear : "";
  const years = new Set(announcements.flatMap(({ ngay_cong_khai: date }) => date ? [yearFormat.format(date)] : []));
  if (year) years.add(year);
  const matches = announcements.filter((item) => {
    const date = item.ngay_cong_khai;
    if (year && (!date || yearFormat.format(date) !== year)) return false;
    if (month && (!date || monthFormat.format(date) !== month)) return false;
    return !search || normalizeHeader(item.tieu_de).includes(search);
  });
  if (oldestFirst) matches.reverse();

  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const requestedPage = Number(readParam(params.trang));
  const page = Number.isInteger(requestedPage) ? Math.max(1, Math.min(pageCount, requestedPage)) : 1;
  const offset = (page - 1) * PAGE_SIZE;
  const items = matches.slice(offset, offset + PAGE_SIZE);
  const firstPage = Math.max(1, Math.min(page - 2, pageCount - 4));
  const pageNumbers = Array.from({ length: Math.min(5, pageCount) }, (_, index) => firstPage + index);

  function pageHref(number: number) {
    const query = new URLSearchParams();
    if (keyword) query.set("q", keyword);
    if (month) query.set("thang", month);
    if (year) query.set("nam", year);
    if (oldestFirst) query.set("sort", "asc");
    query.set("trang", String(number));
    return `/thong-bao?${query}`;
  }

  return (
    <main className="relative isolate min-h-screen bg-[#edf3ef] px-3 py-4 text-[var(--text)] sm:px-6 sm:py-8">
      <PublicBackground />
      <section className="relative mx-auto w-full max-w-5xl rounded-2xl border border-[rgba(0,75,70,0.18)] bg-white/95 p-4 shadow-[0_16px_48px_rgba(25,28,28,0.10)] sm:p-7">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-[var(--accent)] hover:underline">
          <ArrowLeft size={18} aria-hidden="true" /> Về trang chủ
        </Link>
        <header className="my-5 flex items-center gap-3 sm:my-6">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)] sm:size-14">
            <Bell className="size-6 sm:size-7" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-2xl font-bold text-[var(--accent)] sm:text-4xl">Tất cả thông báo</h1>
            <p className="mt-1 text-pretty text-sm text-[var(--muted)] sm:text-base">Thông báo và tài liệu công khai từ Ban Quản trị</p>
          </div>
        </header>

        <form action="/thong-bao" role="search" key={pageHref(1)}>
          <div className="grid grid-cols-2 items-end gap-3 border-b border-[var(--line)] pb-5 text-sm font-semibold md:grid-cols-[2fr_1fr_1fr_auto]">
            <label className="col-span-2 grid gap-1.5 md:col-span-1">
              Từ khóa
              <span className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" size={17} aria-hidden="true" />
                <Input type="search" name="q" defaultValue={keyword} maxLength={150} placeholder="Tìm theo tiêu đề" className="h-11 rounded-lg bg-white pl-10 font-normal" />
              </span>
            </label>
            <label className="grid gap-1.5">
              Tháng
              <select name="thang" defaultValue={month} className={selectClass}>
                <option value="">Tất cả tháng</option>
                {Array.from({ length: 12 }, (_, index) => (
                  <option key={index} value={index + 1}>Tháng {index + 1}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5">
              Năm
              <select name="nam" defaultValue={year} className={selectClass}>
                <option value="">Tất cả năm</option>
                {Array.from(years, (value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <Button type="submit" size="lg" className="col-span-2 h-11 rounded-lg md:col-span-1">
              <Search size={18} aria-hidden="true" /> Tìm kiếm
            </Button>
          </div>
          <div className="my-3 flex flex-wrap items-center justify-between gap-x-2">
            <div className="flex flex-wrap items-center gap-x-3">
              <strong>{matches.length} thông báo</strong>
              {keyword || year || month ? (
                <Link href="/thong-bao" className="text-sm font-semibold text-[var(--accent)] underline underline-offset-4">Xóa bộ lọc</Link>
              ) : null}
            </div>
            <AnnouncementSort oldestFirst={oldestFirst} />
          </div>
        </form>

        <ul className="grid gap-2.5">
          {items.map((item) => {
            const latest = item.id === announcements[0].id;
            return (
              <li key={item.id} className="min-w-0">
                <AnnouncementRow item={item} latest={latest} />
              </li>
            );
          })}
        </ul>
        {!items.length ? (
          <p className="py-12 text-center text-[var(--muted)]">
            {announcements.length ? "Không tìm thấy thông báo phù hợp." : "Chưa có thông báo công khai."}
          </p>
        ) : null}
        {pageCount > 1 ? (
          <footer className="mt-5 flex flex-col items-center justify-between gap-3 border-t border-[var(--line)] pt-5 sm:flex-row">
            <p className="text-sm text-[var(--muted)]">Hiển thị {offset + 1}–{offset + items.length} trong {matches.length} thông báo</p>
            <nav aria-label="Phân trang thông báo" className="flex flex-wrap justify-center gap-1 sm:gap-2">
              {page > 1 ? (
                <Button asChild variant="outline" size="icon">
                  <Link href={pageHref(page - 1)} aria-label="Trang trước"><ChevronLeft size={18} /></Link>
                </Button>
              ) : null}
              {pageNumbers.map((number) => (
                <Button key={number} asChild variant={number === page ? "default" : "outline"} size="icon">
                  <Link href={pageHref(number)} aria-label={`Trang ${number}`} aria-current={number === page ? "page" : undefined}>{number}</Link>
                </Button>
              ))}
              {page < pageCount ? (
                <Button asChild variant="outline" size="icon">
                  <Link href={pageHref(page + 1)} aria-label="Trang sau"><ChevronRight size={18} /></Link>
                </Button>
              ) : null}
            </nav>
          </footer>
        ) : null}
      </section>
    </main>
  );
}
