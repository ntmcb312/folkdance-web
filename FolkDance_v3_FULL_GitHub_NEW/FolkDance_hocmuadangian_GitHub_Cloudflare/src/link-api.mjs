// Safe, public Internet video links stored as metadata in the same private R2 bucket.
export const LINK_PREFIX = "internet-links/";
export const LINK_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.json$/i;
export function internetVideoDetails(input) {
  if (typeof input !== "string" || input.length > 1000) return null;
  let url;try { url = new URL(input.trim()); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host=url.hostname.toLowerCase();
  let embed=null,videoId;
  if (["youtube.com","www.youtube.com","m.youtube.com"].includes(host)) {
    if(url.pathname==="/watch")videoId=url.searchParams.get("v");
    else videoId=url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})(?:\/|$)/)?.[1];
    if(videoId && /^[\w-]{11}$/.test(videoId))embed="https://www.youtube-nocookie.com/embed/"+videoId;
  } else if (["youtu.be","www.youtu.be"].includes(host)) {
    videoId=url.pathname.match(/^\/([\w-]{11})(?:\/|$)/)?.[1];
    if(videoId)embed="https://www.youtube-nocookie.com/embed/"+videoId;
  } else if (["vimeo.com","www.vimeo.com","player.vimeo.com"].includes(host)) {
    const id=url.pathname.match(/^\/(?:video\/)?(\d+)(?:\/|$)/)?.[1];
    if(id)embed="https://player.vimeo.com/video/"+id;
  }
  if(!embed)return null;
  url.hash="";
  return {url:url.toString(),embed};
}
export function normalizeVideoUrl(input) {return internetVideoDetails(input)?.url||null;}
