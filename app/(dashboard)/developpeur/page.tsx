
import { UserRole } from "@prisma/client";
import { notFound, redirect } from "next/navigation";
import { getActiveRoleUser } from "@/lib/require-active-role";

export const dynamic = "force-dynamic";

export default async function DeveloppeurPage() {
  const actor = await getActiveRoleUser([UserRole.DEVELOPPEUR]);

  if (!actor) {
    notFound();
  }

  redirect("/developpeur/references");
}
