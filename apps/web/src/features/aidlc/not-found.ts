import { translate, type Lang } from "./i18n";

/** "Page not found" in the product's words and the viewer's language, for `NotFoundCard`. Server only, like the catalog. */
export const notFoundWords = (lang: Lang) => ({ title: translate(lang, "page.notFound"), text: translate(lang, "page.notFoundText"), back: translate(lang, "page.notFoundBack") });
