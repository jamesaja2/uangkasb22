import { getSettings } from "@/app/actions/admin"
import SettingsClient from "./settings-client"

export default async function SettingsPage() {
  const settings = await getSettings()
  return <SettingsClient initialSettings={settings} />
}
