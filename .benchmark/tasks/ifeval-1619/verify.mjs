export default ({text,check,equal,cases}) => {
  const body = text.replaceAll("\r\n","\n").trim();
  check("末尾附言",/^P\.P\.S\.?[ \t]+\S.*$/m.test(body.split("\n").at(-1)) && body.includes("\n"));
  check("非空占位符",(body.match(/\[[^\[\]\n]*[^\s\[\]][^\[\]\n]*\]/g)??[]).length>=cases[1][1].num_placeholders);
};
