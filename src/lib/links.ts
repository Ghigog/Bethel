/** A course opens on the Study page, in the panel over the calendar. `rest` is a query or hash to add, such as `&unlock=2` or `#capstone`. */
export function courseHref(slug: string, rest = ""): string {
  return `/?course=${encodeURIComponent(slug)}${rest}`;
}
