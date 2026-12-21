import { auth } from "@clerk/nextjs/server";
import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Les routes API ne doivent pas déduire le rôle d'un paramètre client. */
export async function hasActiveRole(
  allowedRoles: readonly UserRole[],
): Promise<boolean> {
  const result = await getActiveRoleUser(allowedRoles);

  return Boolean(result);
}

export async function getActiveRoleUser(
  allowedRoles: readonly UserRole[],
): Promise<{ id: string; role: UserRole } | null> {
  const { userId } = await auth();
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { clerkId: userId },
    select: { role: true, isActive: true, id: true },
  });

  if (!user || !user.isActive || !allowedRoles.includes(user.role)) {
    return null;
  }

  return { id: user.id, role: user.role };
}
