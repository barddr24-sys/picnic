import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Đại Hội Thoát Ly Công Việc — Picnic 16/12",
    short_name: "Picnic 16/12",
    description:
      "Danh sách tiếp tế lương thực cho chuyến Picnic 16/12 — quản lý món ăn, số lượng, thành tiền, chia tiền đầu người và lưu tự động bằng MongoDB.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#fffdf3",
    theme_color: "#4fc3f7",
    lang: "vi",
    categories: ["lifestyle", "productivity", "shopping"],
    icons: [
      {
        src: "/icons/icon-192.png?v=2",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Món chưa mua",
        short_name: "Chưa mua",
        description: "Xem nhanh các mặt hàng chưa mua trong chuyến picnic",
        url: "/?filter=unpurchased",
        icons: [{ src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Tổng tiền",
        short_name: "Tổng tiền",
        description: "Xem tổng chi phí và chia tiền đầu người",
        url: "/#tong-tien",
        icons: [{ src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}

