import { redirect } from "next/navigation"
import { requireMember } from "@/app/actions/auth"
import { getSettings } from "@/app/actions/admin"
import { AppShell } from "@/components/app-shell"

const NAV_ITEMS = [
  {
    href: "/member",
    label: "Dashboard",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1"/>
        <rect x="14" y="3" width="7" height="7" rx="1"/>
        <rect x="3" y="14" width="7" height="7" rx="1"/>
        <rect x="14" y="14" width="7" height="7" rx="1"/>
      </svg>
    ),
  },
  {
    href: "/member/invoices",
    label: "Tagihan Saya",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
        <polyline points="14 2 14 8 20 8"/>
        <line x1="16" y1="13" x2="8" y2="13"/>
        <line x1="16" y1="17" x2="8" y2="17"/>
      </svg>
    ),
  },
  {
    href: "/member/riwayat",
    label: "Riwayat Bayar",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
      </svg>
    ),
  },
  {
    href: "/member/kas",
    label: "Transparansi Kas",
    icon: (
      <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
  },
]

export default async function MemberLayout({ children }: { children: React.ReactNode }) {
  let session, member
  try {
    const result = await requireMember()
    session = result.session
    member = result.member
  } catch {
    redirect("/sign-in")
  }

  const settings = await getSettings()

  return (
    <AppShell
      navItems={NAV_ITEMS}
      role="member"
      userName={session.user.name || ""}
      userEmail={session.user.email}
      orgName={settings?.organizationName ?? "KasKu Arisan"}
    >
      {children}
    </AppShell>
  )
}
