import { getMemberDetailWithInvoices } from "@/app/actions/admin"
import { notFound } from "next/navigation"
import MemberDetailClient from "./member-detail-client"

export default async function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const data = await getMemberDetailWithInvoices(id)
  if (!data) notFound()

  return <MemberDetailClient data={data} />
}
