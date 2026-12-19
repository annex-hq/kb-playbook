"use client";

import { ENTRY_STATUSES, LIST_ORDERS, LIST_SORTS } from "@annex-hq/knowledge/rules";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Field } from "../../components/Field";
import { Select } from "../../components/Select";
import { Switch } from "../../components/Switch";
import { messages } from "../../messages/en";
import {
  activeFilterCount,
  isFiltered,
  type ListFilters,
  listHref,
  NOT_VERIFIED_DAYS,
} from "./list-params";

/** Typing applies the search and the tag after this pause. */
export const SEARCH_DELAY_MS = 300;

export const clearLinkClass =
  "flex min-h-11 items-center self-start font-semibold text-accent outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent";

/** The search field, always shown, and the filters: a row on desktop, a disclosure below 1024 px. */
export function EntryFilters({ filters }: { filters: ListFilters }) {
  const router = useRouter();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  // What the controls show: ahead of `filters` while the list they ask for loads.
  const [chosen, setChosen] = useState(filters);
  // The address this screen last went to: the filters it renders next are its own.
  const sent = useRef(listHref(filters));
  const [shown, setShown] = useState(filters);

  // New filters from elsewhere (Back, Forward) replace what the controls hold; ours keep it.
  if (shown !== filters) {
    setShown(filters);
    if (listHref(filters) !== sent.current) {
      sent.current = listHref(filters);
      setChosen(filters);
    }
  }

  const go = (next: ListFilters) => {
    sent.current = listHref(next);
    router.push(sent.current, { scroll: false });
  };

  // No dependency list: each render while typing restarts the pause.
  useEffect(() => {
    if (listHref(chosen) === sent.current) return;
    const timer = setTimeout(() => go(chosen), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  });

  const type = (values: Partial<ListFilters>) => setChosen({ ...chosen, ...values });
  // Applied at once, with any typed text still waiting for its pause.
  const change = (values: Partial<ListFilters>) => {
    const next = { ...chosen, ...values };
    setChosen(next);
    go(next);
  };
  const active = activeFilterCount(chosen);

  return (
    <search>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          change({});
        }}
      >
        <Field
          label={messages.searchLabel}
          type="search"
          value={chosen.q}
          onChange={(event) => type({ q: event.target.value })}
        />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
          className="flex min-h-11 items-center gap-2 self-start rounded-field border border-border-strong px-4 font-semibold outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent desktop:hidden"
        >
          <svg
            aria-hidden="true"
            className={`size-4 transition-transform ${open ? "rotate-90" : ""}`}
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M6 3l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {messages.filtersToggle(active)}
        </button>
        <div
          id={panelId}
          className={`${open ? "flex" : "hidden"} flex-col gap-3 desktop:flex desktop:flex-row desktop:flex-wrap desktop:items-start`}
        >
          <Select
            label={messages.statusFilterLabel}
            value={chosen.status ?? ""}
            onChange={(event) =>
              change({ status: ENTRY_STATUSES.find((status) => status === event.target.value) })
            }
          >
            <option value="">{messages.anyStatus}</option>
            {ENTRY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {messages.statusNames[status]}
              </option>
            ))}
          </Select>
          <Field
            label={messages.tagFilterLabel}
            value={chosen.tag}
            onChange={(event) => type({ tag: event.target.value })}
          />
          <Select
            label={messages.sortLabel}
            value={chosen.sort ?? ""}
            onChange={(event) => change({ sort: LIST_SORTS.find((s) => s === event.target.value) })}
          >
            <option value="">{messages.sortNames.default}</option>
            {LIST_SORTS.map((sort) => (
              <option key={sort} value={sort}>
                {messages.sortNames[sort]}
              </option>
            ))}
          </Select>
          <Select
            label={messages.orderLabel}
            value={chosen.order ?? "asc"}
            onChange={(event) =>
              change({ order: LIST_ORDERS.find((o) => o === event.target.value) })
            }
          >
            {LIST_ORDERS.map((order) => (
              <option key={order} value={order}>
                {messages.orderNames[order]}
              </option>
            ))}
          </Select>
          <div className="desktop:self-center">
            <Switch
              label={messages.notVerifiedFilter(NOT_VERIFIED_DAYS)}
              description={messages.notVerifiedFilterHelp}
              checked={chosen.notVerified}
              onChange={(event) => change({ notVerified: event.target.checked })}
            />
          </div>
          {isFiltered(chosen) ? (
            <a href="/" className={`${clearLinkClass} desktop:self-center`}>
              {messages.clearFilters}
            </a>
          ) : null}
        </div>
      </form>
    </search>
  );
}
