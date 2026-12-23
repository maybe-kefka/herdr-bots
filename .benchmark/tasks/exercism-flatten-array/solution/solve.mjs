export function solve(array) {
  return array.flat(Infinity).filter(x=>x !== null);
}
