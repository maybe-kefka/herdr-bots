export default ({json,equal,cases}) => {
  equal("交易数",Array.isArray(json)?json.length:null,cases.length);
  cases.forEach((row,i)=>equal("第 "+(i+1)+" 笔交易的字段、格式与顺序",json?.[i],row));
};
