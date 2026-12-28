import { RouteSkeleton } from "@/components/route-skeleton";
import { AIDLC_PROJECT_SHAPE } from "@/features/aidlc/shapes";

/** Loading shape of /aidlc/projects/[id]: the same sections the screen shows while its data loads (AIDLC_PROJECT_SHAPE). */
export default function Loading() {
  return <RouteSkeleton sections={AIDLC_PROJECT_SHAPE} />;
}
