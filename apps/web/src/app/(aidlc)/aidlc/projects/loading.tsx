import { RouteSkeleton } from "@/components/route-skeleton";
import { AIDLC_PROJECTS_SHAPE } from "@/features/aidlc/shapes";

/** Loading shape of /aidlc/projects: the same sections the screen shows while its data loads (AIDLC_PROJECTS_SHAPE). */
export default function Loading() {
  return <RouteSkeleton sections={AIDLC_PROJECTS_SHAPE} />;
}
