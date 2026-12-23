export function solve(matrix) {
  const points = [];
  matrix.forEach((row,i)=>row.forEach((v,j)=>{
    if (v===Math.max(...row) && matrix.every(r=>r[j]>=v))
      points.push({row:i+1,column:j+1});
  }));
  return points.slice(0,1);
}
