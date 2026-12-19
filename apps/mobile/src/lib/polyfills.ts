// Hermes has no ES2023 array helpers or `groupBy` yet, and the code shared with the dashboard uses them.
/* eslint-disable no-extend-native */

type AnyArray = unknown[];

function define(target: object, name: string, value: unknown) {
  if (name in target) return;
  Object.defineProperty(target, name, { value, writable: true, configurable: true });
}

define(
  Array.prototype,
  "toSorted",
  function (this: AnyArray, compare?: (a: unknown, b: unknown) => number) {
    // oxlint-disable-next-line unicorn/no-array-sort -- this is what stands in for toSorted
    return [...this].sort(compare);
  },
);
define(Array.prototype, "toReversed", function (this: AnyArray) {
  // oxlint-disable-next-line unicorn/no-array-reverse -- this is what stands in for toReversed
  return [...this].reverse();
});
define(
  Array.prototype,
  "toSpliced",
  function (this: AnyArray, start: number, remove: number, ...items: AnyArray) {
    const copy = [...this];
    copy.splice(start, remove, ...items);
    return copy;
  },
);
define(Array.prototype, "with", function (this: AnyArray, index: number, value: unknown) {
  const copy = [...this];
  copy[index < 0 ? copy.length + index : index] = value;
  return copy;
});
define(
  Array.prototype,
  "findLast",
  function (this: AnyArray, test: (item: unknown, index: number, all: AnyArray) => boolean) {
    for (let index = this.length - 1; index >= 0; index--) {
      if (test(this[index], index, this)) return this[index];
    }
    return undefined;
  },
);
define(
  Array.prototype,
  "findLastIndex",
  function (this: AnyArray, test: (item: unknown, index: number, all: AnyArray) => boolean) {
    for (let index = this.length - 1; index >= 0; index--) {
      if (test(this[index], index, this)) return index;
    }
    return -1;
  },
);
define(Map, "groupBy", function <T, K>(items: Iterable<T>, keyOf: (item: T, index: number) => K) {
  const groups = new Map<K, T[]>();
  let index = 0;
  for (const item of items) {
    const key = keyOf(item, index++);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
});
define(Object, "groupBy", function <
  T,
>(items: Iterable<T>, keyOf: (item: T, index: number) => PropertyKey) {
  const groups: Record<PropertyKey, T[]> = Object.create(null);
  let index = 0;
  for (const item of items) (groups[keyOf(item, index++)] ??= []).push(item);
  return groups;
});
