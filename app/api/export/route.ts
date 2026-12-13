import { NextResponse } from "next/server";
import JSZip from "jszip";
import { serverClient } from "@/lib/pb";
import { buildExport } from "@/lib/export";

export async function GET(request: Request) {
  const pb = await serverClient();
  const user = pb.authStore.record;
  if (!user) return new NextResponse("sign in required", { status: 401 });
  if (!user.can_export) return new NextResponse("export permission required", { status: 403 });

  const url = new URL(request.url);
  const filters = {
    status: "approved",
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
  };

  const { files, manifest } = await buildExport(pb, user.email, filters);

  await pb.collection("export_events").create({
    exported_by: user.id,
    dataset_version: manifest.dataset_version,
    filters,
    row_counts: Object.fromEntries((manifest.files as any[]).map((f) => [f.name, f.rows])),
  });

  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.content);
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  const blob = await zip.generateAsync({ type: "uint8array" });

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(blob as any, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="iijsc-export-${stamp}.zip"`,
    },
  });
}
