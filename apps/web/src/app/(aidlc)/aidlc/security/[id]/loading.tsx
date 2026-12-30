import { RouteSkeleton } from "@/components/route-skeleton";
import { AIDLC_CHECK_SHAPE } from "@/features/aidlc/shapes";

/** Loading shape of /aidlc/security/[id]: the same sections the screen shows while its data loads (AIDLC_CHECK_SHAPE). */
export default function Loading() {
  return <RouteSkeleton sections={AIDLC_CHECK_SHAPE} />;
}
