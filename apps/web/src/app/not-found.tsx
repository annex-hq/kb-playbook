import { AppShell } from "../components/AppShell";
import { messages } from "../messages/en";

export default function NotFound() {
  return (
    <AppShell reduced>
      <h1 className="text-2xl font-semibold">{messages.pageNotFound}</h1>
    </AppShell>
  );
}
