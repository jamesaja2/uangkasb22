import type { Metadata, Viewport } from "next"
import { Inter, Plus_Jakarta_Sans } from "next/font/google"
import "./globals.css"

const _inter = Inter({ subsets: ["latin"], variable: "--font-body" })
const _plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-heading",
  weight: ["600", "700", "800"],
})

export const metadata: Metadata = {
  title: "KasKu — Sistem Kas Arisan & Koperasi",
  description: "Pencatatan dan penagihan iuran kas otomatis untuk arisan dan koperasi",
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
    apple: "/logo.png",
  },
}

export const viewport: Viewport = {
  themeColor: "#1a365d",
  width: "device-width",
  initialScale: 1,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="bg-background">
      <body className={`${_inter.variable} ${_plusJakarta.variable} antialiased font-body`}>
        {children}
      </body>
    </html>
  )
}
