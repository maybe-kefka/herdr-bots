export default ({json,equal,input}) => {
  function csv(name) {
    const [header,...lines] = input(name+".csv").trim().split(/\r?\n/);
    const names = header.split(",");
    return lines.map(line=>{
      const values = line.split(",");
      return Object.fromEntries(names.map((key,i)=>[key,values[i]]));
    });
  }
  const departments = csv("departments"), employees = csv("employees"), projects = csv("projects");
  const count = values => {
    const totals = {};
    for (const value of values) totals[value] = (totals[value]??0)+1;
    return totals;
  };
  const average = (rows,key)=>Math.round(rows.reduce((sum,r)=>sum+Number(r[key]),0)*100/rows.length)/100;
  const expected = departments.map(({id,name,budget})=>({
    id,name,budget:Number(budget),
    employees:employees.filter(e=>e.department_id===id).map(({id,name,position,skills,years_of_service})=>({
      id,name,position,skills:skills.split(";"),years_of_service:Number(years_of_service),
    })),
    projects:projects.filter(p=>p.department_id===id).map(({name,status,member_ids,deadline})=>({
      name,status,members:member_ids.split(";"),deadline,
    })),
  }));
  equal("根字段",Object.keys(json??{}).sort(),["metadata","organization","statistics"]);
  equal("元数据",json?.metadata,{version:"1.0",timestamp:"2025-01-01T00:00:00Z",generator:"csv"});
  equal("组织与部门关联",json?.organization,{name:"Example",founded:"2000-01-01",departments:expected});
  equal("统计",json?.statistics,{
    averageDepartmentBudget:average(departments,"budget"),totalEmployees:employees.length,
    skillDistribution:count(employees.flatMap(e=>e.skills.split(";"))),
    departmentSizes:count(employees.map(e=>e.department_id)),
    projectStatusDistribution:count(projects.map(p=>p.status)),
    averageYearsOfService:average(employees,"years_of_service"),
  });
};
