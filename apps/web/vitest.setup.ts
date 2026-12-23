import { setKitFallback } from "@starterkit/ui/ds/kit-words";
import { KIT_WORDS } from "@starterkit/ui/lib/kit-words";

// The app gives the kit's English from the root layout (KitEnglishProvider); a component a test renders alone reads it here.
setKitFallback(KIT_WORDS);
