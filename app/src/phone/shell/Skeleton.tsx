// Gray shapes where a list or a chat is about to show, in place of a line of
// text that says it is loading. The words stay, for a screen reader.

type Shape = "rows" | "cards" | "chat";

function Bar({ className }: { className: string }) {
  return <span className={`block rounded-full bg-bubble ${className}`} />;
}

function Row() {
  return (
    <span className="flex items-center gap-3 py-2">
      <span className="h-11 w-11 flex-none rounded-full bg-bubble" />
      <span className="flex flex-1 flex-col gap-2">
        <Bar className="h-3.5 w-2/5" />
        <Bar className="h-3 w-4/5" />
      </span>
    </span>
  );
}

function Card() {
  return (
    <span className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      <span className="flex items-center gap-2">
        <span className="h-8 w-8 flex-none rounded-full bg-bubble" />
        <Bar className="h-3.5 w-1/3" />
      </span>
      <Bar className="h-3 w-full" />
      <Bar className="h-3 w-3/4" />
    </span>
  );
}

function Bubbles() {
  return (
    <>
      <span className="block h-12 w-3/5 self-start rounded-bubble bg-bubble" />
      <span className="block h-9 w-2/5 self-end rounded-bubble bg-bubble" />
      <span className="block h-20 w-4/5 self-start rounded-bubble bg-bubble" />
    </>
  );
}

export function Skeleton({
  label,
  shape = "rows",
  count = 3,
}: {
  /** What is loading, said to a screen reader. */
  label: string;
  shape?: Shape;
  count?: number;
}) {
  const one = shape === "cards" ? <Card /> : <Row />;
  return (
    <div role="status" className="flex w-full flex-col gap-3">
      <span className="sr-only">{label}</span>
      <span
        aria-hidden
        className="flex flex-col gap-3 motion-safe:animate-pulse [animation-duration:1.6s]"
      >
        {shape === "chat" ? (
          <Bubbles />
        ) : (
          Array.from({ length: count }, (_, index) => (
            // The shapes never move or change: their place is their key.
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders
            <span key={index}>{one}</span>
          ))
        )}
      </span>
    </div>
  );
}
