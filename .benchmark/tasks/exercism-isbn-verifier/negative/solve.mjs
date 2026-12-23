export function solve(isbn) {
  const s = isbn.replace(/[^0-9X]/g,"");
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  return [...s].reduce((sum,c,i)=>sum+(c==="X"?10:Number(c))*(10-i),0)%11===0;
}
