// The keyboard on the search (spec 8.8): the arrows walk one row at a time
// across "Go to" and then the chats' results, around at the ends, and
// Enter opens the row. The focus stays in the field, which points at the
// row (aria-activedescendant), as the menu of "/" does (spec 38.11). Home
// and End stay with the text, and Esc with the field, which empties itself.

import { type KeyboardEvent, useEffect, useId, useState } from "react";

export interface ResultKeys {
  /** The ids of the rows start with it: `${listId}-${index}`. */
  listId: string;
  /** The highlighted row; -1 with none. */
  active: number;
  setActive(index: number): void;
  onKeyDown(event: KeyboardEvent<HTMLInputElement>): void;
  inputProps: {
    "aria-controls": string | undefined;
    "aria-autocomplete": "list";
    "aria-activedescendant": string | undefined;
  };
}

/**
 * `places` rows of "Go to" (`${listId}-jumps`), then `results` rows found
 * for `query` (`${listId}-hits`); a new query starts again at the first row.
 */
export function useResultKeys(
  query: string,
  places: number,
  results: number,
  choose: (index: number) => void,
): ResultKeys {
  const listId = useId();
  const count = places + results;
  // Only the lists on screen: neither is there while it has no rows.
  const lists = [places > 0 ? `${listId}-jumps` : "", results > 0 ? `${listId}-hits` : ""];
  const controls = lists.filter((each) => each !== "").join(" ");
  /** The highlighted row, for the query it was chosen on. */
  const [pick, setPick] = useState({ query, index: 0 });
  const active = count === 0 ? -1 : pick.query === query ? Math.min(pick.index, count - 1) : 0;
  const setActive = (index: number) => setPick({ query, index });

  // The highlighted row stays in sight while the arrows move it.
  useEffect(() => {
    if (active >= 0) {
      document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
    }
  }, [listId, active]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (count === 0 || event.nativeEvent.isComposing || event.altKey || event.ctrlKey) {
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : count - 1;
      setActive((active + step) % count);
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      choose(active);
    }
  };

  return {
    listId,
    active,
    setActive,
    onKeyDown,
    inputProps: {
      "aria-controls": controls === "" ? undefined : controls,
      "aria-autocomplete": "list",
      "aria-activedescendant": active >= 0 ? `${listId}-${active}` : undefined,
    },
  };
}
