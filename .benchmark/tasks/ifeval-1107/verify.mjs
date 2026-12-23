export default ({text,check,equal,cases}) => {
  const body = text.replaceAll("\r\n","\n").trim();
  const parts = body.split(/(?<!\*)\*{6}(?!\*)/).map(s=>s.trim());
  check("无逗号", !body.includes(","));
  check("恰好两段不同的回复",parts.length===2 && parts.every(Boolean) && parts[0]!==parts[1]);
};
