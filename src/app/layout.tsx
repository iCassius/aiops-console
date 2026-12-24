import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AIOps Console — Demo Template",
  description:
    "Interactive cluster monitoring and chat-driven operations console demo template.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN" className="dark">
      <body className="min-h-screen bg-[#0b0e14] text-slate-200 font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
