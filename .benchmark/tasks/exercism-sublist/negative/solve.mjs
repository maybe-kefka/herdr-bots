export function solve(listOne, listTwo) {
  const contains = (a,b)=>a.some((_,i)=>b.every((v,j)=>a[i+j]===v));
  if (contains(listOne,listTwo)) return listOne.length===listTwo.length ? "equal" : "superlist";
  return contains(listTwo,listOne) ? "sublist" : "unequal";
}
