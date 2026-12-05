export function mergeSort(items, compare) {
  const source = Array.from(items);

  if (source.length < 2) {
    return source;
  }

  const middle = Math.floor(source.length / 2);
  const left = mergeSort(source.slice(0, middle), compare);
  const right = mergeSort(source.slice(middle), compare);
  const merged = [];
  let leftIndex = 0;
  let rightIndex = 0;

  while (leftIndex < left.length && rightIndex < right.length) {
    if (compare(left[leftIndex], right[rightIndex]) <= 0) {
      merged.push(left[leftIndex]);
      leftIndex++;
    } else {
      merged.push(right[rightIndex]);
      rightIndex++;
    }
  }

  return merged
    .concat(left.slice(leftIndex), right.slice(rightIndex));
}
