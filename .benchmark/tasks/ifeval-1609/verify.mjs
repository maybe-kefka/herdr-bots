export default ({text,check,equal,cases}) => {
  const body = text.replaceAll("\r\n","\n").trim();
  const spec = cases[0][1];
  check("首尾双引号",body.startsWith('"') && body.endsWith('"'));
  const paragraphs = body.replace(/^"|"$/g,"").split("\n\n");
  check("段落数量与分隔",paragraphs.length===spec.num_paragraphs && paragraphs.every(p=>p.trim()) && !body.includes("\n\n\n"));
  equal("首词",paragraphs[spec.nth_paragraph-1]?.match(/^[a-z]+/i)?.[0]?.toLowerCase(),spec.first_word);
};
