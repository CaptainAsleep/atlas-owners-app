import React, { useLayoutEffect, useRef, useState } from "react";

// Full-width desktop layout for long, sectioned screens (2026-12-27).
//
// On phones and tablets this renders its children untouched. At 1024px and up
// it starts a new block at each section heading and lays the blocks out in as
// many columns as the space allows, so a settings page or an editor step uses
// the whole window without its markup being written twice.
//
// heads: component types that start a section (Eyebrow, SectionHead, …). A
//   "label + action" row (a justify-between div whose first child is a
//   heading or a <label>) starts one too.
// Anything with data-full before the first section sits above the columns at
// full width; further down it stays with its own heading.
//
// A block keeps the column it was first given, so adding a rental or typing
// in a field never makes a form jump sideways.

function flatten(children, prefix = "") {
  return React.Children.toArray(children).flatMap((c) => {
    if (!React.isValidElement(c)) return c === "" || (typeof c === "string" && !c.trim()) ? [] : [c];
    const key = `${prefix}${c.key}`;
    return c.type === React.Fragment ? flatten(c.props.children, `${key}/`) : [React.cloneElement(c, { key })];
  });
}

function isHead(el, heads) {
  if (!React.isValidElement(el)) return false;
  if (heads.includes(el.type) || el.props["data-section"]) return true;
  const cls = typeof el.props.className === "string" ? el.props.className : "";
  if (el.type !== "div" || !/justify-between/.test(cls)) return false;
  const first = React.Children.toArray(el.props.children)[0];
  return React.isValidElement(first) && (first.type === "label" || heads.includes(first.type) || /items-baseline/.test(cls));
}

// Rough height, only used to balance the columns.
function weigh(node) {
  if (!React.isValidElement(node)) return typeof node === "string" ? node.length / 90 : 0;
  if (typeof node.type !== "string") return node.props.rows ? 5 : 2.5;
  return 0.6 + React.Children.toArray(node.props.children).reduce((n, c) => n + weigh(c), 0);
}

export default function DeskSections({ desktop, heads = [], maxColumns = 2, minWidth = 400, gap = 28, children }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  const placed = useRef({ columns: 0, map: new Map() });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!desktop || !el) return undefined;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [desktop]);

  if (!desktop) return children;

  const full = [];
  const blocks = [];
  let headed = false;
  flatten(children).forEach((c) => {
    const head = isHead(c, heads);
    if (React.isValidElement(c) && c.props["data-full"] && !headed) {
      full.push(...blocks.splice(0).flatMap((b) => b.items), c); // keep what came before it above it
      return;
    }
    headed = headed || head;
    if (blocks.length === 0 || head) blocks.push({ key: c.key ?? `t${blocks.length}`, items: [] });
    blocks[blocks.length - 1].items.push(c);
  });

  const fits = Math.max(1, Math.floor((width + gap) / (minWidth + gap)));
  const columns = Math.max(1, Math.min(maxColumns, fits, blocks.length));
  if (placed.current.columns !== columns) placed.current = { columns, map: new Map() };
  const totals = Array(columns).fill(0);
  const cols = Array.from({ length: columns }, () => []);
  blocks.forEach((b) => {
    const known = placed.current.map.get(b.key);
    const at = known ?? totals.indexOf(Math.min(...totals));
    placed.current.map.set(b.key, at);
    totals[at] += b.items.reduce((n, c) => n + weigh(c), 0);
    cols[at].push(b);
  });

  return (
    <div ref={ref}>
      {full}
      {width > 0 && (
        <div className="grid items-start" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, columnGap: gap, marginTop: full.length ? 12 : 0 }}>
          {cols.map((list, i) => (
            <div key={i} className="desk-col min-w-0">
              {list.map((b) => <div key={b.key} className="desk-block">{b.items}</div>)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
