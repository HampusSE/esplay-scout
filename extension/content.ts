// Only visible page links are read. No cookies, page internals or network interception.
function inspect(){
 const links=Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(a=>a.getClientRects().length>0);
 const ids=Array.from(new Set(links.map(a=>a.href.match(/^https:\/\/steamcommunity\.com\/profiles\/(\d{17})(?:\/|$)/)?.[1]).filter((s):s is string=>!!s)));
 const match=location.pathname.match(/^\/m\/([A-Za-z0-9_-]+)/)?.[1]||null;
 return {url:location.origin+location.pathname,match,ids,mode:location.pathname.endsWith('/replay')?'replay':'page'};
}
chrome.runtime.onMessage.addListener((message,_sender,reply)=>{if(message?.type==='inspect')reply(inspect());});
