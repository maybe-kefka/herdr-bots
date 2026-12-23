export function solve(array) {
  return array.flat(Infinity).filter(x=>Boolean(x));
}
