export default ({text,check,equal,cases}) => {
  const body = text.replaceAll("\r\n","\n").trim();
  check("末尾附言",/^P\.P\.S\.?[ \t]+\S.*$/m.test(body.split("\n").at(-1)) && body.includes("\n"));
  equal("星号列表条数",body.split("\n").filter(x=>/^\s*\*\s+\S/.test(x)).length,cases[1][1].num_bullets);
};
