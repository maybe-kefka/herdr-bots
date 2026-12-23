export function solve(value) {
  const stack = [];
  for (const c of value) {
    if ("([{".includes(c)) stack.push(c);
    const i = ")]}".indexOf(c);
    if (i >= 0 && stack.pop() !== "([{"[i]) return false;
  }
  return stack.length === 0;
}
