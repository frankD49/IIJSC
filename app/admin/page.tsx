import { redirect } from "next/navigation";
import { serverClient } from "@/lib/pb";
import AdminPanel from "@/components/AdminPanel";

export default async function AdminPage() {
  const pb = await serverClient();
  if (pb.authStore.record?.role !== "admin") redirect("/");
  const users = await pb.collection("users").getFullList({ sort: "email" });
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="page-title">Staff accounts</h1>
        <p className="page-sub">Roles and export permissions.</p>
      </div>
      <AdminPanel users={JSON.parse(JSON.stringify(users))} />
    </div>
  );
}
