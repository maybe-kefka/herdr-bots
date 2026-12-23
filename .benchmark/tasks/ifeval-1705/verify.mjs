export default ({text,check,equal,cases}) => {
  const body = text.replaceAll("\r\n","\n").trim();
  check("末尾附言",/^P\.P\.S\.?[ \t]+\S.*$/m.test(body.split("\n").at(-1)) && body.includes("\n"));
  check("结尾原文",body.endsWith(cases[1][1].end_phrase));
};
