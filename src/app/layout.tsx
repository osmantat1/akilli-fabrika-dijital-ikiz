import type { Metadata, Viewport } from "next";
import { Inter, Sora, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext"], display: "swap" });
const sora = Sora({ variable: "--font-sora", subsets: ["latin", "latin-ext"], display: "swap" });
const jetbrainsMono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin", "latin-ext"], display: "swap" });

export const metadata: Metadata = {
  title: "Akıllı Fabrika Dijital İkizi",
  description:
    "Üretim tesisinin etkileşimli 3D dijital ikizi: konveyör, robot kollar, CNC, kalite kontrol, paketleme, AGV ve akıllı depo. Makineye tıklayınca telemetri paneli açılır; arıza simülasyonu hattı yavaşlatır ve kuyruk biriktirir.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a2540",
};

/** Sahne JS'i yüklenmeden indirme başlasın: GLTFLoader/HDRLoader aynı fetch isteğini önbellekten alır */
const ONYUKLE = ["ortam-1k.hdr", "salon.glb", "hat.glb", "cnc.glb", "rob-kaynak.glb", "rob-montaj.glb", "kalite.glb", "paket.glb", "agv.glb", "depo.glb"];

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="tr" className={`${inter.variable} ${sora.variable} ${jetbrainsMono.variable} h-full antialiased`}>
      <head>
        {ONYUKLE.map((f) => (
          <link key={f} rel="preload" href={`/fabrika/${f}`} as="fetch" crossOrigin="anonymous" />
        ))}
      </head>
      <body className="min-h-full bg-background text-foreground">{children}</body>
    </html>
  );
}
