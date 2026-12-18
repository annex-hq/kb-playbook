"use client";

import { type KeyboardEvent, type ReactNode, useId } from "react";

export interface Tab {
  key: string;
  label: string;
  panel: ReactNode;
  /** The panel takes the focus: for one that holds nothing focusable. */
  focusable?: boolean;
}

export interface TabsProps {
  /** Accessible name of the list of tabs. */
  label: string;
  tabs: readonly Tab[];
  selected: number;
  onSelect: (index: number) => void;
}

/** ARIA tabs. Arrows, Home and End move between them. Every panel stays mounted. */
export function Tabs({ label, tabs, selected, onSelect }: TabsProps) {
  const id = useId();

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = {
      ArrowRight: (selected + 1) % tabs.length,
      ArrowLeft: (selected + tabs.length - 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onSelect(next);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={handleKeyDown}
        className="flex gap-2 border-b border-border"
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`${id}-${tab.key}-tab`}
            aria-selected={index === selected}
            aria-controls={`${id}-${tab.key}`}
            tabIndex={index === selected ? 0 : -1}
            onClick={() => onSelect(index)}
            className={`min-h-11 min-w-11 px-4 outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent ${
              index === selected ? "border-b-4 border-accent font-semibold" : "text-text-muted"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.key}
          role="tabpanel"
          id={`${id}-${tab.key}`}
          aria-labelledby={`${id}-${tab.key}-tab`}
          tabIndex={tab.focusable ? 0 : undefined}
          hidden={index !== selected}
        >
          {tab.panel}
        </div>
      ))}
    </>
  );
}
