import { redirect } from "next/navigation";
import { serverClient } from "@/lib/pb";
import AdminPanel from "@/components/AdminPanel";

export default async function AdminPage() {
  const pb = await serverClient();
  if (pb.authStore.record?.role !== "admin") redirect("/");
  const users = await pb.collection("users").getFullList({ sort: "email" });
  return (
    <div className="space-y-4 max-w-3xl">
      <h1 className="text-xl font-semibold">Staff accounts</h1>
      <AdminPanel users={JSON.parse(JSON.stringify(users))} />
    </div>
  );
}
