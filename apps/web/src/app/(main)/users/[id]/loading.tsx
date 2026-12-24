import { RouteSkeleton } from "@/components/route-skeleton";
import { USER_DETAIL_PRODUCT_SHAPE, USER_DETAIL_SHAPE } from "@/features/users/shapes";
import { config } from "@/lib/server/config";

/** Loading shape of /users/[id]: the same sections the screen shows while its data loads (the starter kit's or the product's). */
export default function Loading() {
  return <RouteSkeleton sections={config().STARTER_MODULES ? USER_DETAIL_SHAPE : USER_DETAIL_PRODUCT_SHAPE} />;
}
