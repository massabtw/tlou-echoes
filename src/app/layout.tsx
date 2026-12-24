import type { Metadata } from "next";
import { Cormorant_Garamond, Oswald } from "next/font/google";
import "./globals.css";

const oswald = Oswald({
  subsets: ["latin"],
  weight: ["300", "400", "500", "700"],
  variable: "--font-oswald",
  display: "swap",
});

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});

export const metadata: Metadata = {
  title: "The Last of Us — Echoes",
  description: "Dentro da memória de quem não soube esquecer.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${oswald.variable} ${cormorant.variable}`}>
      <body className="bg-[#020303] text-[#EAE6DF] font-serif overflow-hidden select-none antialiased">
        {children}
      </body>
    </html>
  );
}
