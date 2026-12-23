export default ({json,equal,cases}) => {
  equal("回答数量", Array.isArray(json) ? json.length : null, cases.length);
  cases.forEach((target,i)=>equal("第 "+(i+1)+" 题",json?.[i],target));
};
