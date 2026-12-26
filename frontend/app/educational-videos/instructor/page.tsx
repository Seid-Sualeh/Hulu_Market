import { redirect } from "next/navigation";

export default function LegacyInstructorDashboardPage() {
  redirect("/dashboard?section=academy");
}
