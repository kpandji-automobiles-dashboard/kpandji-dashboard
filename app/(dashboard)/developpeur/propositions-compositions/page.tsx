import { UserRole } from "@prisma/client";
import CompositionProposalsPage from "@/components/CompositionProposalsPage";
export const dynamic = "force-dynamic";
export default function Page() { return <CompositionProposalsPage role={UserRole.DEVELOPPEUR} />; }
