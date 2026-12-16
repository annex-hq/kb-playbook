"use client";

import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import { messages } from "../../../messages/en";

const TABS = [
  { key: "members", label: messages.membersTitle },
  { key: "invitations", label: messages.invitationsTitle },
] as const;

/**
 * The tabs of the Accounts screen, Members first. Arrows, Home and End move between them. Both
 * panels stay mounted, so that an invitation link survives a change of tab.
 */
export function AccountTabs(panels: { members: ReactNode; invitations: ReactNode }) {
  const [selected, setSelected] = useState(0);
  const id = useId();

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = {
      ArrowRight: (selected + 1) % TABS.length,
      ArrowLeft: (selected + TABS.length - 1) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <>
      <div
        role="tablist"
        aria-label={messages.accountsTabsLabel}
        onKeyDown={handleKeyDown}
        className="flex gap-2 border-b border-border"
      >
        {TABS.map((tab, index) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`${id}-${tab.key}-tab`}
            aria-selected={index === selected}
            aria-controls={`${id}-${tab.key}`}
            tabIndex={index === selected ? 0 : -1}
            onClick={() => setSelected(index)}
            className={`min-h-11 min-w-11 px-4 outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent ${
              index === selected ? "border-b-4 border-accent font-semibold" : "text-text-muted"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {TABS.map((tab, index) => (
        <div
          key={tab.key}
          role="tabpanel"
          id={`${id}-${tab.key}`}
          aria-labelledby={`${id}-${tab.key}-tab`}
          hidden={index !== selected}
        >
          <div className="flex flex-col gap-6">{panels[tab.key]}</div>
        </div>
      ))}
    </>
  );
}
