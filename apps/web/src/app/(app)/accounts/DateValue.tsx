// A fixed time zone: the server and the browser render the same text.
const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function DateValue({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{dateFormat.format(date)} UTC</time>;
}
