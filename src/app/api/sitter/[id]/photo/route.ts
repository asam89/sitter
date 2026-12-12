import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPublicStorage } from "@/lib/public-storage";
import { isShareable } from "@/lib/public-sitter";
import { getSession } from "@/lib/session";

// Streams a sitter's profile photo. Anyone may see it once she has agreed to
// that (photo shown publicly, or featured on Meet our team); otherwise only
// people who are signed in. Photos are stored outside the web root so runtime
// uploads persist across container rebuilds via a mounted volume.
export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  const profile = await prisma.sitterProfile.findUnique({
    where: { id: params.id },
    select: {
      photoPath: true,
      photoPublic: true,
      publicOptIn: true,
      showcased: true,
      isListed: true,
      listingPaused: true,
      user: { select: { suspended: true } },
    },
  });
  if (!profile?.photoPath) {
    return new NextResponse("Not found", { status: 404 });
  }
  const isPublic =
    isShareable(profile) &&
    (profile.photoPublic || (profile.publicOptIn && profile.showcased));
  if (!isPublic && !(await getSession())?.user) {
    return new NextResponse("Not found", { status: 404 });
  }

  let bytes: Buffer;
  try {
    bytes = await getPublicStorage().get(profile.photoPath);
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }

  const ext = profile.photoPath.split(".").pop()?.toLowerCase();
  const contentType =
    ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": contentType,
      // Short-lived so a replaced or hidden photo propagates within minutes,
      // and never in a shared cache unless anyone may see it.
      "Cache-Control": isPublic ? "public, max-age=300" : "private, max-age=60",
      "Content-Disposition": "inline",
    },
  });
}
