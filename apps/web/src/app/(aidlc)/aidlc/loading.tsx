import { RouteSkeleton } from "@/components/route-skeleton";
import { AIDLC_HOME_SHAPE } from "@/features/aidlc/shapes";

/** Loading shape of /aidlc (Home); a page below it without its own shows a title and one block (RouteSkeleton). */
export default function Loading() {
  return <RouteSkeleton sections={AIDLC_HOME_SHAPE} />;
}
