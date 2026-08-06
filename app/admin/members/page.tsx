import { getMembers } from "@/app/actions/admin"
import MembersClient from "./members-client"

export default async function MembersPage() {
  const members = await getMembers()
  return <MembersClient initialMembers={members} />
}
