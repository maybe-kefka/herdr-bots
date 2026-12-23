export function solve(maximumWeight, items) {
  const best = Array(maximumWeight+1).fill(0);
  for (const {weight,value} of items)
    for (let w=weight;w<=maximumWeight;w++)
      best[w] = Math.max(best[w],best[w-weight]+value);
  return best[maximumWeight];
}
