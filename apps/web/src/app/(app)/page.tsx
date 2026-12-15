import { knowledgePlaceholder } from "@annex-hq/knowledge";
import { messages } from "../../messages/en";

export default function Home() {
  return (
    <h1 className="text-2xl font-semibold">
      {messages.appName} ({knowledgePlaceholder})
    </h1>
  );
}
