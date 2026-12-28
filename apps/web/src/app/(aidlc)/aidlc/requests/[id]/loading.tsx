import { RouteSkeleton } from "@/components/route-skeleton";
import { AIDLC_RUN_SHAPE } from "@/features/aidlc/shapes";

/** Loading shape of /aidlc/requests/[id]: the same sections the screen shows while its data loads (AIDLC_RUN_SHAPE). */
export default function Loading() {
  return <RouteSkeleton sections={AIDLC_RUN_SHAPE} />;
}
