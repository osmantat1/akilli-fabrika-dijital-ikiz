import type { NextConfig } from "next";

// STATIC_EXPORT=1: sunucusuz barındırma (Netlify, AWS Amplify) için düz HTML/JS çıktısı (out/).
// Varsayılan: Docker imajı yalnız sunucu paketini taşısın diye bağımsız çıktı.
const statik = process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = statik
  ? { output: "export" }
  : {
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
