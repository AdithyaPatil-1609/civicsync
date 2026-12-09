import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { loadCity } from "@/lib/cityData";
import { readSession, SESSION_COOKIE } from "@/lib/session";
import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";

export default async function Home() {
  const session = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) redirect("/login");
  const { landmarks, roads, water, wards, power } = loadCity();
  return <Dashboard data={{ landmarks, roads, water, wards, power }} user={{ name: session.name, email: session.email }} />;
}
