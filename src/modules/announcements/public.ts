import { prisma } from "@/src/modules/database";

export function getPublicAnnouncements(take?: number) {
  return prisma.thongBaoCongKhai.findMany({
    where: { trang_thai: "CONG_KHAI" },
    orderBy: [{ ngay_cong_khai: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    take,
    select: {
      id: true,
      tieu_de: true,
      mo_ta_ngan: true,
      duong_dan_file: true,
      mime_type: true,
      ngay_cong_khai: true,
    },
  });
}
