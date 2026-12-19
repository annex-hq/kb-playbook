import type { MemberPrincipal } from "@annex-hq/auth";
import { listEntries, toConsultIndexItem } from "@annex-hq/knowledge";
import { parseConsultListOptions } from "../api/consult-list-params.ts";
import { paginated } from "../api/pagination.ts";

/** The consult index for one authenticated member and query string. */
export async function consultListEntries(
  principal: MemberPrincipal,
  searchParams: URLSearchParams,
) {
  const options = parseConsultListOptions(searchParams);
  const page = await listEntries(principal, options);
  return paginated(page.items.map(toConsultIndexItem), page.total, {
    limit: page.limit,
    offset: page.offset,
  });
}
