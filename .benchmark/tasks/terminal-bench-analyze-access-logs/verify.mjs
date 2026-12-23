export default ({text,equal,input}) => {
  const rows = ["access-1.log","access-2.log"].flatMap(f=>input(f).trim().split("\n"));
  const clients = new Set(), urls = new Map();
  let missing = 0;
  for (const row of rows) {
    const [,ip,url,status] = row.match(/^(\S+).*?"\S+ (\S+) HTTP\/[^"]+" (\d+)/);
    clients.add(ip);
    urls.set(url,(urls.get(url)??0)+1);
    if (status==="404") missing++;
  }
  const top = [...urls].sort(([a,n],[b,m])=>m-n || (a<b?-1:1)).slice(0,3);
  const lines = text.trimEnd().split(/\r?\n/);
  equal("请求与客户端",lines.slice(0,2),["Total requests: "+rows.length,"Unique IP addresses: "+clients.size]);
  equal("访问量前三名",lines.slice(2,6),["Top 3 URLs:",...top.map(([url,n])=>"  "+url+": "+n)]);
  equal("状态码统计",lines.slice(6),["404 errors: "+missing]);
};
