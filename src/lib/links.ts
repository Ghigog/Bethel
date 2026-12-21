/** A course opens on the Study page, on the touch screen. `rest` is a query or hash to add, such as `&unlock=2` or `#capstone`. */
export function courseHref(slug: string, rest = ""): string {
  return `/?course=${encodeURIComponent(slug)}${rest}`;
}
