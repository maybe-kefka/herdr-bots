export function solve(size) {
  const grid = Array.from({length:size},()=>Array(size).fill(0));
  let r=0,c=0,dr=0,dc=1;
  for (let i=1;i<=size*size;i++) {
    grid[r][c] = i;
    if (grid[r+dr]?.[c+dc] !== 0) [dr,dc] = [dc,-dr];
    r+=dr;
    c+=dc;
  }
  return size ? grid : [[]];
}
