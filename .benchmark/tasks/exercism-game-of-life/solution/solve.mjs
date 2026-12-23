export function solve(matrix) {
  return matrix.map((row,r)=>row.map((cell,c)=>{
    let live = 0;
    for (let i=r-1;i<=r+1;i++) for (let j=c-1;j<=c+1;j++)
      if (i!==r || j!==c) live += matrix[i]?.[j] ?? 0;
    return Number(live===3 || (live===2 && cell));
  }));
}
