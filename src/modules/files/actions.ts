"use server";

import { parse, runAction } from "@/lib/action";
import * as svc from "./service";

export async function requestUploadAction(input: unknown) {
  return runAction(() => svc.requestUpload(parse(svc.requestUploadSchema, input)));
}

export async function finalizeUploadAction(fileId: string) {
  return runAction(async () => {
    const f = await svc.finalizeUpload(String(fileId));
    return { id: f.id, name: f.originalName, size: f.size, url: f.visibility === "PUBLIC" ? svc.publicFileUrl(f.key) : null };
  });
}
