import type { MemberPrincipal } from "@annex-hq/auth";
import { getEntry, toConsultGetItem } from "@annex-hq/knowledge";

/** One visible active entry for the consult get route and MCP `get_entry`. */
export async function consultGetEntry(principal: MemberPrincipal, slug: string) {
  const entry = await getEntry(principal, slug, { activeOnly: true });
  return toConsultGetItem(entry);
}
