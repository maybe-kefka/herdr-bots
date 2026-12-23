export function solve(factors, limit) {
  const numbers = new Set();
  for (const f of factors) if (f>0)
    for (let n=f;n<=limit;n+=f) numbers.add(n);
  return [...numbers].reduce((a,b)=>a+b,0);
}
