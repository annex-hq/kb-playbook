"use client";

import { type ReactNode, useState } from "react";
import { Tabs } from "../../../components/Tabs";
import { messages } from "../../../messages/en";

const TABS = [
  { key: "members", label: messages.membersTitle },
  { key: "invitations", label: messages.invitationsTitle },
] as const;

/**
 * The tabs of the Accounts screen, Members first. Both panels stay mounted, so that an invitation
 * link survives a change of tab.
 */
export function AccountTabs(panels: { members: ReactNode; invitations: ReactNode }) {
  const [selected, setSelected] = useState(0);
  return (
    <Tabs
      label={messages.accountsTabsLabel}
      tabs={TABS.map((tab) => ({
        ...tab,
        panel: <div className="flex flex-col gap-6">{panels[tab.key]}</div>,
      }))}
      selected={selected}
      onSelect={setSelected}
    />
  );
}
