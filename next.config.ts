import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker imajı yalnız sunucu paketini taşısın diye bağımsız çıktı
  output: "standalone",
  // modeller sık değişmez: tekrar ziyarette yeniden indirilmesin
  async headers() {
    const onbellek = [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }];
    return [
      { source: "/fabrika/:dosya*", headers: onbellek },
      { source: "/yukleme/:dosya*", headers: onbellek },
    ];
  },
};

export default nextConfig;
