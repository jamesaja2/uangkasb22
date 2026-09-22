"use client"

import { useState, useTransition, useEffect } from "react"
import { addMember, updateMember, removeMember } from "@/app/actions/admin"
import { useRouter } from "next/navigation"
import Link from "next/link"
import type { Member } from "@/lib/db/schema"
import { format } from "date-fns"

interface Props {
  initialMembers: Member[]
}

export default function MembersClient({ initialMembers }: Props) {
  const [members, setMembers] = useState(initialMembers)
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ email: "", name: "", phone: "", address: "", isAdmin: false })
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  useEffect(() => {
    setMembers(initialMembers)
  }, [initialMembers])

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const { name, value, type } = e.target
    setForm((f) => ({ ...f, [name]: type === "checkbox" ? (e.target as HTMLInputElement).checked : value }))
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const tempMember: Member = {
      id: "temp-" + Date.now(),
      email: form.email.toLowerCase().trim(),
      name: form.name || null,
      phone: form.phone || null,
      address: form.address || null,
      isAdmin: form.isAdmin,
      isActive: true,
      addedBy: "Admin",
      createdAt: new Date() as any,
      updatedAt: new Date() as any,
    }
    setMembers((prev) => [tempMember, ...prev])
    setForm({ email: "", name: "", phone: "", address: "", isAdmin: false })
    setShowAdd(false)

    startTransition(async () => {
      try {
        await addMember(form)
        router.refresh()
      } catch (err: any) {
        setError(err.message)
        setMembers(initialMembers)
      }
    })
  }

  async function handleRemove(id: string) {
    if (!confirm("Nonaktifkan anggota ini?")) return
    setMembers((prev) => prev.filter((m) => m.id !== id))
    startTransition(async () => {
      await removeMember(id)
      router.refresh()
    })
  }

  async function toggleAdmin(member: Member) {
    setMembers((prev) => prev.map((m) => m.id === member.id ? { ...m, isAdmin: !m.isAdmin } : m))
    startTransition(async () => {
      await updateMember(member.id, { isAdmin: !member.isAdmin })
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Anggota</h1>
          <p className="text-muted-foreground text-sm mt-1">{members.filter(m => m.isActive).length} anggota aktif</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-2 bg-primary text-primary-foreground font-semibold px-4 py-2.5 rounded-xl hover:opacity-90 transition-opacity text-sm"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4"/>
          </svg>
          Tambah Anggota
        </button>
      </div>

      {/* Add modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="bg-card rounded-2xl border border-border shadow-xl w-full max-w-md p-6">
            <h2 className="font-heading font-bold text-lg text-foreground mb-5">Tambah Anggota Baru</h2>
            {error && (
              <div className="bg-destructive/10 border border-destructive/20 text-destructive text-sm rounded-lg p-3 mb-4">{error}</div>
            )}
            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Email Google <span className="text-destructive">*</span></label>
                <input name="email" type="email" required value={form.email} onChange={handleChange}
                  placeholder="anggota@gmail.com"
                  className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Nama Lengkap</label>
                <input name="name" type="text" value={form.name} onChange={handleChange}
                  placeholder="Nama anggota"
                  className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Nomor HP</label>
                <input name="phone" type="tel" value={form.phone} onChange={handleChange}
                  placeholder="08xxxxxxxxxx"
                  className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Alamat</label>
                <textarea name="address" value={form.address} onChange={handleChange}
                  placeholder="Alamat lengkap"
                  rows={2}
                  className="w-full border border-input rounded-lg px-3 py-2.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring resize-none" />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input name="isAdmin" type="checkbox" checked={form.isAdmin} onChange={handleChange}
                  className="w-4 h-4 rounded border-input accent-primary" />
                <span className="text-sm font-medium text-foreground">Jadikan Admin</span>
              </label>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => { setShowAdd(false); setError(null) }}
                  className="flex-1 border border-border text-foreground font-semibold py-2.5 rounded-xl hover:bg-muted transition-colors text-sm">
                  Batal
                </button>
                <button type="submit" disabled={isPending}
                  className="flex-1 bg-primary text-primary-foreground font-semibold py-2.5 rounded-xl hover:opacity-90 transition-opacity disabled:opacity-60 text-sm">
                  {isPending ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Members table */}
      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Anggota</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden md:table-cell">No. HP</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Role</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden md:table-cell">Didaftarkan</th>
                <th className="text-left px-6 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {members.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">Belum ada anggota.</td>
                </tr>
              )}
              {members.map((m) => (
                <tr key={m.id} className={`hover:bg-muted/30 transition-colors ${!m.isActive ? "opacity-50" : ""}`}>
                  <td className="px-6 py-3">
                    <Link
                      href={`/admin/members/${m.id}`}
                      className="font-medium text-foreground hover:text-primary transition-colors hover:underline block"
                    >
                      {m.name || "-"}
                    </Link>
                    <p className="text-xs text-muted-foreground">{m.email}</p>
                  </td>
                  <td className="px-6 py-3 text-muted-foreground hidden md:table-cell">{m.phone || "-"}</td>
                  <td className="px-6 py-3">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                      m.isAdmin
                        ? "bg-primary/10 text-primary border-primary/20"
                        : "bg-muted text-muted-foreground border-border"
                    }`}>
                      {m.isAdmin ? "Admin" : "Anggota"}
                    </span>
                    {!m.isActive && (
                      <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-600 border border-red-200">
                        Nonaktif
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-3 text-muted-foreground hidden md:table-cell text-xs">
                    {m.createdAt ? format(new Date(m.createdAt), "d MMM yyyy") : "-"}
                  </td>
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-2.5">
                      <Link
                        href={`/admin/members/${m.id}`}
                        className="text-xs font-semibold text-primary hover:underline bg-primary/5 hover:bg-primary/10 px-2.5 py-1 rounded-lg border border-primary/20 transition-colors inline-block"
                      >
                        Detail & Tagihan
                      </Link>
                      <button
                        onClick={() => toggleAdmin(m)}
                        disabled={isPending}
                        className="text-xs text-muted-foreground hover:text-foreground font-medium disabled:opacity-50"
                      >
                        {m.isAdmin ? "Cabut Admin" : "Jadikan Admin"}
                      </button>
                      {m.isActive && (
                        <button
                          onClick={() => handleRemove(m.id)}
                          disabled={isPending}
                          className="text-xs text-destructive hover:underline font-medium disabled:opacity-50"
                        >
                          Nonaktifkan
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
