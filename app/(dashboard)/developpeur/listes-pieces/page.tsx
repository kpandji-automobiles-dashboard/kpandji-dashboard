import { UserRole } from "@prisma/client";
import OfficialPartListsPage from "@/components/OfficialPartListsPage";

export const dynamic = "force-dynamic";
export default function Page() { return <OfficialPartListsPage role={UserRole.DEVELOPPEUR} />; }
