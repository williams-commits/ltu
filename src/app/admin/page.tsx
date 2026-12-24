import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionWallet } from "@/lib/session";
import AdminConsolePage from "./admin-console";

export const instant = false;

export default async function AdminPage() {
  const walletId = await getSessionWallet();
  if (!walletId) notFound();

  const user = await prisma.user.findUnique({
    where: { walletId },
    select: { role: true },
  });
  if (user?.role !== "ADMIN" && user?.role !== "SUPPORT") notFound();

  return <AdminConsolePage initialRole={user.role} />;
}
