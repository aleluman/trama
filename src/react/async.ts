import { useMemo, useState, useSyncExternalStore, type ComponentType } from "react";
import { jsx } from "react/jsx-runtime";
import { openingOf, type FieldSource } from "./field.js";
import { sameEntries } from "./form-state.js";
import type { CommonFieldProps } from "./props.js";

// Creates the option list of its view, from the session or from the handle of
// a row, which only a field that is not hidden has, and adds it to the props
// of the renderer with actions that keep their identity. The server and the
// hydration render the list of the opening, when its params then differ.
export const AsyncField = ({
  renderer,
  source,
  ...props
}: CommonFieldProps<unknown> & {
  readonly renderer: ComponentType<CommonFieldProps<unknown>>;
  readonly source: FieldSource;
}) => {
  const [list] = useState(() => source.list(props.name));
  const server = () => {
    const current = list.getSnapshot();
    const opened = openingOf(source.owner)?.lists.get(props.name);
    return opened === undefined || sameEntries(opened, current) ? current : opened;
  };
  const snapshot = useSyncExternalStore(list.subscribe, list.getSnapshot, server);
  const view = useMemo(
    () =>
      Object.freeze({
        ...snapshot,
        open: list.open,
        search: list.search,
        more: list.more,
        retry: list.retry,
      }),
    [list, snapshot],
  );
  return jsx(renderer, { ...props, list: view } as CommonFieldProps<unknown>);
};
